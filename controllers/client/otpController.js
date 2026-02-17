// Backend\controllers\client\otpController.js

const crypto = require('crypto');
const User = require('../../models/User');
const Account = require('../../models/client/Account');
const emailService = require('../../services/notificationEmailService');

// Store OTPs temporarily (in production, use Redis)
const otpStore = new Map();

// Generate OTP
const generateOTP = () => {
    return crypto.randomInt(100000, 999999).toString();
};

// Cleanup expired entries every minute
setInterval(() => {
    const now = Date.now();
    for (const [key, value] of otpStore.entries()) {
        if (now > value.expiresAt) otpStore.delete(key);
    }
}, 60 * 1000);


// ─────────────────────────────────────────────────────────────────────────────
//  EXPORTED UTILITIES
//  Called directly by withdrawalController — not HTTP routes
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Creates OTP, stores it, sends email.
 * Called by withdrawalController in Phase 1 (after all validations pass).
 * Returns the otpKey string.
 */
exports.createAndSendWithdrawalOTP = async ({
    userId,
    account,
    amount,
    paymentMethod,
    userEmail,
    userFirstname
}) => {
    const otp = generateOTP();
    const otpKey = `withdrawal_${userId}_${Date.now()}`;

    otpStore.set(otpKey, {
        otp,
        userId,
        expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes
        attempts: 0
    });

    const WITHDRAWAL_FEE = 1;
    const amountToReceive = Number(amount) - WITHDRAWAL_FEE;

    const emailTemplate = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <title>Withdrawal OTP Verification</title>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 650px; margin: 0 auto; padding: 5px; }
                .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0; }
                .content { background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px; }
                .otp-box { background: white; border: 2px solid #667eea; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0; }
                .otp-code { font-size: 32px; font-weight: bold; color: #667eea; letter-spacing: 8px; }
                .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
                .fee-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 14px; }
                .warning { background: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 5px; margin: 20px 0; }
                .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>🔐 Withdrawal OTP Verification</h1>
                    <p>Secure your withdrawal transaction</p>
                </div>
                <div class="content">
                    <h2>Hi ${userFirstname}!</h2>
                    <p>You have requested a withdrawal. Please use the OTP below to complete this transaction:</p>

                    <div class="otp-box">
                        <div class="otp-code">${otp}</div>
                        <p style="margin: 10px 0 0 0; color: #666;">This OTP will expire in 5 minutes</p>
                    </div>

                    <div class="details">
                        <h3>📋 Transaction Details</h3>
                        <p><strong>Account:</strong> ${account.mt5Account}</p>
                        <p><strong>Account Type:</strong> ${account.accountType}</p>
                        <p><strong>Payment Method:</strong> ${paymentMethod}</p>
                        <hr style="border: none; border-top: 1px solid #eee; margin: 10px 0;" />
                        <div class="fee-row">
                            <span>Requested Amount:</span>
                            <span><strong>$${Number(amount).toFixed(2)}</strong></span>
                        </div>
                        <div class="fee-row">
                            <span>Processing Fee:</span>
                            <span style="color: #dc3545;">-$${WITHDRAWAL_FEE.toFixed(2)}</span>
                        </div>
                        <div class="fee-row" style="font-weight: bold; border-top: 1px solid #eee; padding-top: 8px; margin-top: 4px;">
                            <span>You Will Receive:</span>
                            <span style="color: #28a745;">$${amountToReceive.toFixed(2)}</span>
                        </div>
                        <p style="margin-top: 12px;"><strong>Date:</strong> ${new Date().toLocaleString()}</p>
                    </div>

                    <div class="warning">
                        <h4 style="color: #856404; margin: 0 0 10px 0;">🚨 Security Notice</h4>
                        <p style="margin: 0; color: #856404;">If you did not request this withdrawal, please contact our support team immediately and do not share this OTP with anyone.</p>
                    </div>

                    <div class="footer">
                        <p>This is an automated notification from ${process.env.SITE_NAME} CRM.</p>
                        <p>If you have any questions, please contact our support team.</p>
                    </div>
                </div>
            </div>
        </body>
        </html>`;

    await emailService.sendEmail({
        to: userEmail,
        subject: `Withdrawal OTP Verification - ${process.env.SITE_NAME}`,
        html: emailTemplate
    });

    return otpKey;
};

/**
 * Verifies OTP for a given otpKey.
 * Returns { success: true } or { success: false, message, remainingAttempts? }
 * Called by withdrawalController in Phase 2.
 */
exports.verifyOTPByKey = (otpKey, otp, userId) => {
    if (!otpStore.has(otpKey)) {
        return {
            success: false,
            message: 'Invalid or expired OTP. Please submit the withdrawal form again.'
        };
    }

    const otpData = otpStore.get(otpKey);

    // Ownership check
    if (otpData.userId !== userId) {
        return { success: false, message: 'Unauthorized OTP session' };
    }

    // Expiry check
    if (Date.now() > otpData.expiresAt) {
        otpStore.delete(otpKey);
        return {
            success: false,
            message: 'OTP has expired. Please submit the withdrawal form again.'
        };
    }

    // Max attempts check
    if (otpData.attempts >= 3) {
        otpStore.delete(otpKey);
        return {
            success: false,
            message: 'Too many failed attempts. Please submit the withdrawal form again.'
        };
    }

    // OTP match check
    if (otpData.otp !== otp) {
        otpData.attempts++;
        return {
            success: false,
            message: 'Invalid OTP',
            remainingAttempts: 3 - otpData.attempts
        };
    }

    // Verified — delete immediately (one-time use)
    otpStore.delete(otpKey);
    return { success: true };
};


// ─────────────────────────────────────────────────────────────────────────────
//  WITHDRAWAL OTP ROUTES
//  /api/otp/withdrawal/send    → now redirected (withdrawalController owns this)
//  /api/otp/withdrawal/verify  → now redirected (withdrawalController owns this)
//  /api/otp/withdrawal/resend  → still active (user can resend from OTP screen)
// ─────────────────────────────────────────────────────────────────────────────

exports.sendWithdrawalOTP = async (req, res) => {
    return res.status(400).json({
        success: false,
        message: 'Please use POST /api/withdrawals to initiate a withdrawal'
    });
};

exports.verifyWithdrawalOTP = async (req, res) => {
    return res.status(400).json({
        success: false,
        message: 'Please use POST /api/withdrawals with otp and otpKey fields to verify'
    });
};

exports.resendWithdrawalOTP = async (req, res, next) => {
    try {
        const { otpKey } = req.body;

        if (!otpStore.has(otpKey)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid or expired OTP session. Please submit the withdrawal form again.'
            });
        }

        const otpData = otpStore.get(otpKey);

        // Ownership check
        if (otpData.userId !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized'
            });
        }

        // Generate fresh OTP
        const newOtp = generateOTP();
        otpData.otp = newOtp;
        otpData.expiresAt = Date.now() + 5 * 60 * 1000;
        otpData.attempts = 0;

        const user = await User.findById(req.user.id);

        const emailTemplate = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>Withdrawal OTP Verification</title>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 650px; margin: 0 auto; padding: 5px; }
                    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0; }
                    .content { background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px; }
                    .otp-box { background: white; border: 2px solid #667eea; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0; }
                    .otp-code { font-size: 32px; font-weight: bold; color: #667eea; letter-spacing: 8px; }
                    .warning { background: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 5px; margin: 20px 0; }
                    .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>🔐 Withdrawal OTP Verification (Resent)</h1>
                        <p>Secure your withdrawal transaction</p>
                    </div>
                    <div class="content">
                        <h2>Hi ${user.firstname}!</h2>
                        <p>Here is your new OTP for withdrawal verification:</p>

                        <div class="otp-box">
                            <div class="otp-code">${newOtp}</div>
                            <p style="margin: 10px 0 0 0; color: #666;">This OTP will expire in 5 minutes</p>
                        </div>

                        <div class="warning">
                            <h4 style="color: #856404; margin: 0 0 10px 0;">🚨 Security Notice</h4>
                            <p style="margin: 0; color: #856404;">If you did not request this withdrawal, please contact our support team immediately and do not share this OTP with anyone.</p>
                        </div>

                        <div class="footer">
                            <p>This is an automated notification from ${process.env.SITE_NAME} CRM.</p>
                        </div>
                    </div>
                </div>
            </body>
            </html>`;

        await emailService.sendEmail({
            to: user.email,
            subject: `Withdrawal OTP Verification (Resent) - ${process.env.SITE_NAME}`,
            html: emailTemplate
        });

        res.status(200).json({
            success: true,
            message: 'New OTP sent to your email address',
            expiresIn: 300
        });

    } catch (error) {
        console.error('Error resending withdrawal OTP:', error);
        next(error);
    }
};


// ─────────────────────────────────────────────────────────────────────────────
//  PROFILE UPDATE OTP — unchanged from original
// ─────────────────────────────────────────────────────────────────────────────

exports.sendProfileUpdateOTP = async (req, res, next) => {
    try {
        const { updateType, formData } = req.body;

        const otp = generateOTP();
        const otpKey = `profile_update_${req.user.id}_${Date.now()}`;

        otpStore.set(otpKey, {
            otp,
            userId: req.user.id,
            updateData: { updateType, formData },
            expiresAt: Date.now() + 5 * 60 * 1000,
            attempts: 0
        });

        const user = await User.findById(req.user.id);

        const updateTypeLabels = {
            personalInfo: 'Personal Information',
            accountDetails: 'Account Details',
            walletDetails: 'Wallet Details'
        };

        const emailTemplate = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>Profile Update OTP Verification</title>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 650px; margin: 0 auto; padding: 5px; }
                    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0; }
                    .content { background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px; }
                    .otp-box { background: white; border: 2px solid #667eea; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0; }
                    .otp-code { font-size: 32px; font-weight: bold; color: #667eea; letter-spacing: 8px; }
                    .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
                    .warning { background: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 5px; margin: 20px 0; }
                    .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>🔐 Profile Update OTP Verification</h1>
                        <p>Secure your profile update</p>
                    </div>
                    <div class="content">
                        <h2>Hi ${user.firstname}!</h2>
                        <p>You have requested to update your ${updateTypeLabels[updateType]}. Please use the OTP below to verify this change:</p>

                        <div class="otp-box">
                            <div class="otp-code">${otp}</div>
                            <p style="margin: 10px 0 0 0; color: #666;">This OTP will expire in 5 minutes</p>
                        </div>

                        <div class="details">
                            <h3>📋 Update Details</h3>
                            <p><strong>Update Type:</strong> ${updateTypeLabels[updateType]}</p>
                            <p><strong>Date:</strong> ${new Date().toLocaleString()}</p>
                        </div>

                        <div class="warning">
                            <h4 style="color: #856404; margin: 0 0 10px 0;">🚨 Security Notice</h4>
                            <p style="margin: 0; color: #856404;">If you did not request this update, please contact our support team immediately and do not share this OTP with anyone.</p>
                        </div>

                        <div class="footer">
                            <p>This is an automated notification from ${process.env.SITE_NAME} CRM.</p>
                            <p>If you have any questions, please contact our support team.</p>
                        </div>
                    </div>
                </div>
            </body>
            </html>`;

        await emailService.sendEmail({
            to: user.email,
            subject: `Profile Update OTP Verification - ${process.env.SITE_NAME}`,
            html: emailTemplate
        });

        res.status(200).json({
            success: true,
            message: 'OTP sent to your email address',
            otpKey,
            expiresIn: 300
        });

    } catch (error) {
        console.error('Error sending profile update OTP:', error);
        next(error);
    }
};

exports.verifyProfileUpdateOTP = async (req, res, next) => {
    try {
        const { otpKey, otp } = req.body;

        if (!otpStore.has(otpKey)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid or expired OTP session'
            });
        }

        const otpData = otpStore.get(otpKey);

        if (Date.now() > otpData.expiresAt) {
            otpStore.delete(otpKey);
            return res.status(400).json({
                success: false,
                message: 'OTP has expired'
            });
        }

        if (otpData.attempts >= 3) {
            otpStore.delete(otpKey);
            return res.status(400).json({
                success: false,
                message: 'Too many failed attempts. Please request a new OTP.'
            });
        }

        if (otpData.otp !== otp) {
            otpData.attempts++;
            return res.status(400).json({
                success: false,
                message: 'Invalid OTP',
                remainingAttempts: 3 - otpData.attempts
            });
        }

        otpStore.delete(otpKey);

        res.status(200).json({
            success: true,
            message: 'OTP verified successfully',
            updateData: otpData.updateData
        });

    } catch (error) {
        console.error('Error verifying profile update OTP:', error);
        next(error);
    }
};


// ─────────────────────────────────────────────────────────────────────────────
//  IB WITHDRAWAL OTP — unchanged from original
// ─────────────────────────────────────────────────────────────────────────────

exports.sendIBWithdrawalOTP = async (req, res, next) => {
    try {
        const { amount, withdrawalMethod, bankDetails, walletDetails } = req.body;

        const otp = generateOTP();
        const otpKey = `ib_withdrawal_${req.user.id}_${Date.now()}`;

        otpStore.set(otpKey, {
            otp,
            userId: req.user.id,
            withdrawalData: { amount, withdrawalMethod, bankDetails, walletDetails },
            expiresAt: Date.now() + 5 * 60 * 1000,
            attempts: 0
        });

        const user = await User.findById(req.user.id);

        const emailTemplate = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>IB Withdrawal OTP Verification</title>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 650px; margin: 0 auto; padding: 5px; }
                    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0; }
                    .content { background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px; }
                    .otp-box { background: white; border: 2px solid #667eea; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0; }
                    .otp-code { font-size: 32px; font-weight: bold; color: #667eea; letter-spacing: 8px; }
                    .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
                    .warning { background: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 5px; margin: 20px 0; }
                    .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>🔐 IB Commission Withdrawal OTP</h1>
                        <p>Secure your commission withdrawal</p>
                    </div>
                    <div class="content">
                        <h2>Hi ${user.firstname}!</h2>
                        <p>You have requested to withdraw your IB commission. Please use the OTP below to verify:</p>

                        <div class="otp-box">
                            <div class="otp-code">${otp}</div>
                            <p style="margin: 10px 0 0 0; color: #666;">This OTP will expire in 5 minutes</p>
                        </div>

                        <div class="details">
                            <h3>📋 Withdrawal Details</h3>
                            <p><strong>Amount:</strong> $${amount}</p>
                            <p><strong>Method:</strong> ${withdrawalMethod === 'bank' ? 'Bank Transfer' : 'Cryptocurrency Wallet'}</p>
                            <p><strong>Date:</strong> ${new Date().toLocaleString()}</p>
                        </div>

                        <div class="warning">
                            <h4 style="color: #856404; margin: 0 0 10px 0;">🚨 Security Notice</h4>
                            <p style="margin: 0; color: #856404;">If you did not request this withdrawal, please contact support immediately.</p>
                        </div>

                        <div class="footer">
                            <p>This is an automated notification from ${process.env.SITE_NAME} CRM.</p>
                        </div>
                    </div>
                </div>
            </body>
            </html>`;

        await emailService.sendEmail({
            to: user.email,
            subject: `IB Withdrawal OTP Verification - ${process.env.SITE_NAME}`,
            html: emailTemplate
        });

        res.status(200).json({
            success: true,
            message: 'OTP sent to your email address',
            otpKey,
            expiresIn: 300
        });

    } catch (error) {
        console.error('Error sending IB withdrawal OTP:', error);
        next(error);
    }
};

exports.verifyIBWithdrawalOTP = async (req, res, next) => {
    try {
        const { otpKey, otp } = req.body;

        if (!otpStore.has(otpKey)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid or expired OTP session'
            });
        }

        const otpData = otpStore.get(otpKey);

        if (otpData.userId !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized OTP session'
            });
        }

        if (Date.now() > otpData.expiresAt) {
            otpStore.delete(otpKey);
            return res.status(400).json({
                success: false,
                message: 'OTP has expired'
            });
        }

        if (otpData.attempts >= 3) {
            otpStore.delete(otpKey);
            return res.status(400).json({
                success: false,
                message: 'Too many failed attempts. Please request a new OTP.'
            });
        }

        if (otpData.otp !== otp) {
            otpData.attempts++;
            return res.status(400).json({
                success: false,
                message: 'Invalid OTP',
                remainingAttempts: 3 - otpData.attempts
            });
        }

        otpStore.delete(otpKey);

        res.status(200).json({
            success: true,
            message: 'OTP verified successfully',
            withdrawalData: otpData.withdrawalData
        });

    } catch (error) {
        console.error('Error verifying IB withdrawal OTP:', error);
        next(error);
    }
};

exports.resendIBWithdrawalOTP = async (req, res, next) => {
    try {
        const { otpKey } = req.body;

        if (!otpStore.has(otpKey)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid OTP session'
            });
        }

        const otpData = otpStore.get(otpKey);

        if (otpData.userId !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized'
            });
        }

        const newOtp = generateOTP();
        otpData.otp = newOtp;
        otpData.expiresAt = Date.now() + 5 * 60 * 1000;
        otpData.attempts = 0;

        const user = await User.findById(req.user.id);

        const emailTemplate = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>IB Withdrawal OTP Verification (Resent)</title>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 650px; margin: 0 auto; padding: 5px; }
                    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0; }
                    .content { background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px; }
                    .otp-box { background: white; border: 2px solid #667eea; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0; }
                    .otp-code { font-size: 32px; font-weight: bold; color: #667eea; letter-spacing: 8px; }
                    .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>🔐 IB Commission Withdrawal OTP (Resent)</h1>
                    </div>
                    <div class="content">
                        <h2>Hi ${user.firstname}!</h2>
                        <p>Here is your new OTP for IB withdrawal verification:</p>

                        <div class="otp-box">
                            <div class="otp-code">${newOtp}</div>
                            <p style="margin: 10px 0 0 0; color: #666;">This OTP will expire in 5 minutes</p>
                        </div>

                        <div class="details">
                            <h3>📋 Withdrawal Details</h3>
                            <p><strong>Amount:</strong> $${otpData.withdrawalData.amount}</p>
                            <p><strong>Method:</strong> ${otpData.withdrawalData.withdrawalMethod === 'bank' ? 'Bank Transfer' : 'Cryptocurrency Wallet'}</p>
                        </div>
                    </div>
                </div>
            </body>
            </html>`;

        await emailService.sendEmail({
            to: user.email,
            subject: `IB Withdrawal OTP (Resent) - ${process.env.SITE_NAME}`,
            html: emailTemplate
        });

        res.status(200).json({
            success: true,
            message: 'New OTP sent to your email address',
            expiresIn: 300
        });

    } catch (error) {
        console.error('Error resending IB withdrawal OTP:', error);
        next(error);
    }
};