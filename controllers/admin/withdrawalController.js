// Backend\controllers\admin\withdrawalController.js

const Withdrawal = require('../../models/Withdrawal');
const Account = require('../../models/client/Account');
const User = require('../../models/User');
const axios = require('axios');
const { metaApi } = require('../../api/metaApi');
require('dotenv').config();

// MT5 API Configuration
const MANAGER_INDEX = process.env.Manager_Index; // fallback to 3 if not set


const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure upload directory exists
const uploadDir = path.join(__dirname, '../../uploads/withdrawal-proofs');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer for file upload
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir)  // ← Use the already defined uploadDir
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
        cb(null, 'payment-' + uniqueSuffix + path.extname(file.originalname))
    }
});

const fileFilter = (req, file, cb) => {
    // Accept images and PDFs only
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
        cb(null, true);
    } else {
        cb(new Error('Only image and PDF files are allowed!'), false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

exports.uploadPaymentProof = upload.single('proofDocument');


// Helper function to save API responses to JSON file
const saveApiResponse = async (withdrawalId, responseType, responseData) => {
    try {
        const logsDir = path.join(__dirname, '..', '..', 'logs', 'withdrawal-api-responses');

        // Create directory if it doesn't exist
        if (!fs.existsSync(logsDir)) {
            fs.mkdirSync(logsDir, { recursive: true });
        }

        const timestamp = new Date().toISOString().replace(/:/g, '-');
        const filename = `withdrawal_${withdrawalId}_${responseType}_${timestamp}.json`;
        const filePath = path.join(logsDir, filename);

        const logData = {
            withdrawalId,
            responseType,
            timestamp: new Date().toISOString(),
            response: responseData
        };

        await fs.promises.writeFile(filePath, JSON.stringify(logData, null, 2));
        console.log(`API response saved to: ${filePath}`);

        return filePath;
    } catch (error) {
        console.error('Error saving API response:', error);
    }
};


exports.getAllWithdrawals = async (req, res) => {

    try {
        const withdrawals = await Withdrawal.find()
            .populate({
                path: 'user',
                select: 'firstname lastname email avatar'
            })
            .populate({
                path: 'account',
                select: 'mt5Account balance accountType'
            })
            .sort({ requestedDate: -1 });

        res.status(200).json(withdrawals);
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Error fetching withdrawals',
            error: error.message
        });
    }
};

exports.approveWithdrawal = async (req, res) => {
    try {
        const { id } = req.params;
        const { remarks = 'Congratulations', utrNumber, paymentDate } = req.body;

        // Validate payment proof data
        if (!utrNumber || !paymentDate) {
            return res.status(400).json({
                success: false,
                message: 'UTR number and payment date are required'
            });
        }
        // Find withdrawal with populated data
        const withdrawal = await Withdrawal.findById(id)
            .populate('account')
            .populate('user');

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal not found'
            });
        }

        if (withdrawal.status !== 'Pending') {
            return res.status(400).json({
                success: false,
                message: 'Withdrawal has already been processed'
            });
        }

        // Check if account has sufficient balance
        if (withdrawal.account.balance < withdrawal.amount) {
            return res.status(400).json({
                success: false,
                message: 'Insufficient balance in account'
            });
        }

        // Call MT5 API to execute withdrawal
        const mt5Response = await callMT5WithdrawAPI(
            withdrawal.account.mt5Account,
            withdrawal.amount,
            `Withdrawal approval for ${withdrawal.user.firstname} ${withdrawal.user.lastname} - ID: ${withdrawal._id}`
        );

        if (!mt5Response.success) {
            return res.status(400).json({
                success: false,
                message: 'MT5 withdrawal failed',
                error: mt5Response.error
            });
        }

        // Update account balance in database with the actual balance from MT5
        const updatedAccount = await Account.findByIdAndUpdate(
            withdrawal.account._id,
            {
                balance: mt5Response.data.Balance,
                equity: mt5Response.data.Equity,
                freeMargin: mt5Response.data.FreeMargin,
                margin: mt5Response.data.Margin,
                credit: mt5Response.data.Credit,
                lastUpdated: new Date()
            },
            { new: true }
        );

        // Prepare payment proof data
        const paymentProofData = {
            utrNumber,
            paymentDate: new Date(paymentDate),
            proofDocument: req.file ? {
                filename: req.file.filename,
                fileType: req.file.mimetype,
                fileUrl: `/uploads/withdrawal-proofs/${req.file.filename}`,
                uploadedAt: new Date()
            } : undefined
        };

        // Update withdrawal status with MT5 transaction details and payment proof


        // Update withdrawal status with MT5 transaction details
        withdrawal.status = 'Approved';
        withdrawal.approvedDate = new Date();
        withdrawal.remarks = remarks;
        withdrawal.mt5Ticket = mt5Response.data.Ticket;
        withdrawal.mt5TransactionId = mt5Response.data.Ticket;
        withdrawal.processedAmount = mt5Response.data.Amount;
        withdrawal.paymentProof = paymentProofData;
        await withdrawal.save();

        // Populate user data for notifications
        await withdrawal.populate('user', 'firstname lastname email');

        // Trigger notifications
        if (req.notificationTriggers) {
            await req.notificationTriggers.handleWithdrawalStatusChange(
                withdrawal.toObject(),
                'Pending' // Previous status before approval
            );
        }

        // TODO: Send notification email to user

        res.status(200).json({
            success: true,
            message: 'Withdrawal approved and processed successfully',
            withdrawal: {
                ...withdrawal.toObject(),
                account: {
                    ...withdrawal.account.toObject(),
                    balance: updatedAccount.balance,
                    equity: updatedAccount.equity
                }
            },
            mt5Response: {
                ticket: mt5Response.data.Ticket,
                newBalance: mt5Response.data.Balance,
                message: mt5Response.data.Message
            }
        });

    } catch (error) {
        console.error('Error in withdrawal approval:', error);

        // If it's an MT5 API error, provide more specific error message
        if (error.response && error.response.data) {
            return res.status(500).json({
                success: false,
                message: 'MT5 API Error: ' + (error.response.data.message || 'Unknown error'),
                error: error.response.data
            });
        }

        res.status(500).json({
            success: false,
            message: 'Error approving withdrawal',
            error: error.message
        });
    }
};

exports.rejectWithdrawal = async (req, res) => {
    try {
        const { id } = req.params;
        const { remarks } = req.body;

        if (!remarks) {
            return res.status(400).json({
                success: false,
                message: 'Rejection remarks are required'
            });
        }

        const withdrawal = await Withdrawal.findById(id);

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal not found'
            });
        }

        if (withdrawal.status !== 'Pending') {
            return res.status(400).json({
                success: false,
                message: 'Withdrawal has already been processed'
            });
        }

        // Update withdrawal status
        withdrawal.status = 'Rejected';
        withdrawal.rejectedDate = new Date();
        withdrawal.remarks = remarks;
        await withdrawal.save();

        // Populate user data for notifications
        await withdrawal.populate('user', 'firstname lastname email');

        // Trigger notifications
        if (req.notificationTriggers) {
            await req.notificationTriggers.handleWithdrawalStatusChange(
                withdrawal.toObject(),
                'Pending' // Previous status before rejection
            );
        }

        // TODO: Send notification email to user

        res.status(200).json({
            success: true,
            message: 'Withdrawal rejected successfully',
            withdrawal
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Error rejecting withdrawal',
            error: error.message
        });
    }
};

// Helper function to call MT5 API
async function callMT5WithdrawAPI(mt5Account, amount, comment) {
    try {
        const params = {
            Manager_Index: MANAGER_INDEX,
            MT5Account: mt5Account,
            Amount: amount,
            Comment: comment
        };

        const response = await metaApi.get(`/MakeWithdrawBalance`, {
            params
        });

        // Save API response to JSON file (extract withdrawalId from comment if available)
        const withdrawalIdMatch = comment.match(/withdrawal[_\s]?(\w+)/i);
        const withdrawalId = withdrawalIdMatch ? withdrawalIdMatch[1] : 'unknown';
        await saveApiResponse(withdrawalId, 'withdrawal', {
            request: params,
            response: response.data,
            statusCode: response.status
        });

        // Check if the response indicates success - verify both status code and response
        if (response.status === 200 &&
            response.data &&
            response.data.error !== true &&
            response.data.status === 'success' &&
            response.data.Result === true) {
            return {
                success: true,
                data: response.data
            };
        } else {
            return {
                success: false,
                error: response.data?.message || response.data?.Message || 'Unknown MT5 API error',
                data: response.data
            };
        }

    } catch (error) {
        console.error('MT5 API Error:', error.response?.data || error.message);

        // Save error response to JSON file
        const withdrawalIdMatch = comment.match(/ID:\s*(\w+)/i);
        const withdrawalId = withdrawalIdMatch ? withdrawalIdMatch[1] : 'unknown';
        await saveApiResponse(withdrawalId, 'error', {
            request: params,
            error: error.message,
            response: error.response?.data || null,
            statusCode: error.response?.status || null
        });

        return {
            success: false,
            error: error.response?.data?.message || error.message || 'MT5 API connection failed',
            data: null
        };
    }
}