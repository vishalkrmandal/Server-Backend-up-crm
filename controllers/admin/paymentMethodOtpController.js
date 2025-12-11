const crypto = require('crypto');
const User = require('../../models/User');
const emailService = require('../../services/notificationEmailService');

const otpStore = new Map();

const generateOTP = () => {
    return crypto.randomInt(100000, 999999).toString();
};

exports.sendPaymentMethodOTP = async (req, res, next) => {
    try {
        const { updateType, paymentMethod, accountDetails } = req.body;

        const otp = generateOTP();
        const otpKey = `payment_method_${req.user.id}_${Date.now()}`;

        otpStore.set(otpKey, {
            otp,
            userId: req.user.id,
            updateType,
            expiresAt: Date.now() + 5 * 60 * 1000,
            attempts: 0
        });

        const user = await User.findById(req.user.id);

        const emailTemplate = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>Payment Method OTP Verification</title>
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
                        <h1>🔐 Payment Method Verification</h1>
                        <p>Secure your payment method ${updateType}</p>
                    </div>
                    <div class="content">
                        <h2>Hi ${user.firstname}!</h2>
                        <p>You are ${updateType === 'update' ? 'updating' : 'adding'} a payment method. Please use the OTP below to verify:</p>
                        
                        <div class="otp-box">
                            <div class="otp-code">${otp}</div>
                            <p style="margin: 10px 0 0 0; color: #666;">This OTP will expire in 5 minutes</p>
                        </div>

                        <div class="details">
                            <h3>📋 Details</h3>
                            <p><strong>Action:</strong> ${updateType === 'update' ? 'Update' : 'Add'} Payment Method</p>
                            <p><strong>Type:</strong> ${paymentMethod}</p>
                            ${accountDetails ? `<p><strong>Account:</strong> ${accountDetails}</p>` : ''}
                            <p><strong>Date:</strong> ${new Date().toLocaleString()}</p>
                        </div>

                        <div class="warning">
                            <h4 style="color: #856404; margin: 0 0 10px 0;">🚨 Security Notice</h4>
                            <p style="margin: 0; color: #856404;">If you did not request this, contact support immediately.</p>
                        </div>

                        <div class="footer">
                            <p>This is an automated notification from ${process.env.SITE_NAME} CRM.</p>
                        </div>
                    </div>
                </div>
            </body>
            </html>
        `;

        await emailService.sendEmail({
            to: user.email,
            subject: `Payment Method OTP - ${process.env.SITE_NAME}`,
            html: emailTemplate
        });

        res.status(200).json({
            success: true,
            message: 'OTP sent to your email',
            otpKey,
            expiresIn: 300
        });

    } catch (error) {
        console.error('Error sending payment method OTP:', error);
        next(error);
    }
};

exports.verifyPaymentMethodOTP = async (req, res, next) => {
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
                message: 'Too many failed attempts'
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
            message: 'OTP verified successfully'
        });

    } catch (error) {
        console.error('Error verifying payment method OTP:', error);
        next(error);
    }
};

exports.resendPaymentMethodOTP = async (req, res, next) => {
    try {
        const { otpKey } = req.body;

        if (!otpStore.has(otpKey)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid OTP session'
            });
        }

        const otpData = otpStore.get(otpKey);
        const newOtp = generateOTP();
        otpData.otp = newOtp;
        otpData.expiresAt = Date.now() + 5 * 60 * 1000;
        otpData.attempts = 0;

        const user = await User.findById(req.user.id);

        // Send email (similar template as above)

        res.status(200).json({
            success: true,
            message: 'New OTP sent',
            expiresIn: 300
        });

    } catch (error) {
        next(error);
    }
};