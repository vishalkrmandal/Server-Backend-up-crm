require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const connectDB = require('../config/db');

// Import models
const User = require('../models/User');
const Account = require('../models/client/Account');
const TempUser = require('../models/TempUser');
const TempAccount = require('../models/TempAccount');
const Botx = require('../models/Botx');
const Deposit = require('../models/Deposit');
const Transfer = require('../models/client/Transfer');
const Withdrawal = require('../models/withdrawal');
const IBClientConfiguration = require('../models/client/IBClientConfiguration');
const IBClosedTrades = require('../models/IBClosedTrade');  // ✅ Fixed: was IBClosedTrade
const IBCommission = require('../models/IBCommission');
const IBWithdrawal = require('../models/IBWithdrawal');
const Notification = require('../models/Notification');
const Ticket = require('../models/Ticket');
const Message = require('../models/Message');

// Main cleanup function (NO TRANSACTIONS)
const cleanupSuspendedUsers = async () => {
    try {
        console.log('🔍 Starting cleanup process for suspended users...\n');

        // Step 1: Find all suspended users
        const suspendedUsers = await User.find({ status: 'suspended' });

        if (suspendedUsers.length === 0) {
            console.log('ℹ️  No suspended users found. Exiting...');
            return;
        }

        console.log(`📊 Found ${suspendedUsers.length} suspended user(s)\n`);

        const successfullyProcessed = [];
        const failedUsers = [];

        for (const user of suspendedUsers) {
            console.log(`\n👤 Processing user: ${user.email} (ID: ${user._id})`);

            try {
                // Step 2: Find and backup user's accounts
                const userAccounts = await Account.find({ user: user._id });
                console.log(`   📁 Found ${userAccounts.length} account(s)`);

                const mt5Accounts = userAccounts.map(acc => acc.mt5Account);

                // Step 3: Backup accounts to TempAccount
                if (userAccounts.length > 0) {
                    const tempAccounts = userAccounts.map(acc => ({
                        originalAccountId: acc._id,
                        originalUserId: user._id,
                        mt5Account: acc.mt5Account,
                        investor_pwd: acc.investor_pwd,
                        master_pwd: acc.master_pwd,
                        name: acc.name,
                        leverage: acc.leverage,
                        accountType: acc.accountType,
                        groupName: acc.groupName,
                        platform: acc.platform,
                        balance: acc.balance,
                        equity: acc.equity,
                        status: acc.status,
                        managerIndex: acc.managerIndex
                    }));

                    await TempAccount.insertMany(tempAccounts);
                    console.log(`   ✅ Backed up ${tempAccounts.length} account(s) to TempAccount`);
                }

                // Step 4: Delete related data from all tables with error handling

                // Helper function to safely delete
                const safeDelete = async (Model, query, modelName) => {
                    try {
                        const result = await Model.deleteMany(query);
                        console.log(`   🗑️  Deleted ${result.deletedCount} ${modelName} record(s)`);
                        return result.deletedCount;
                    } catch (error) {
                        // If collection doesn't exist, just skip it
                        if (error.code === 26 || error.message.includes('ns not found')) {
                            console.log(`   ⚠️  ${modelName} collection not found - skipping`);
                            return 0;
                        }
                        console.error(`   ❌ Error deleting ${modelName}:`, error.message);
                        throw error;
                    }
                };

                // Delete all related data
                await safeDelete(Botx, { user: user._id }, 'Botx');
                await safeDelete(Deposit, { user: user._id }, 'Deposit');
                await safeDelete(Transfer, { user: user._id }, 'Transfer');
                await safeDelete(Withdrawal, { user: user._id }, 'Withdrawal');
                await safeDelete(IBClientConfiguration, { userId: user._id }, 'IBClientConfiguration');

                // IBClosedTrades (by MT5 accounts)
                if (mt5Accounts.length > 0) {
                    await safeDelete(IBClosedTrades, { mt5Account: { $in: mt5Accounts } }, 'IBClosedTrades');
                }

                await safeDelete(IBCommission, { clientId: user._id }, 'IBCommission');
                await safeDelete(IBWithdrawal, { userId: user._id }, 'IBWithdrawal');
                await safeDelete(Notification, { recipient: user._id }, 'Notification');
                await safeDelete(Ticket, { createdBy: user._id }, 'Ticket');
                await safeDelete(Message, { sender: user._id }, 'Message');

                // Step 5: Delete accounts
                await safeDelete(Account, { user: user._id }, 'Account');

                // Step 6: Backup user to TempUser
                const tempUser = new TempUser({
                    originalUserId: user._id,
                    firstname: user.firstname,
                    lastname: user.lastname,
                    email: user.email,
                    role: user.role,
                    country: user.country,
                    phone: user.phone,
                    dateofbirth: user.dateofbirth,
                    status: user.status,
                    referredBy: user.referredBy
                });

                await tempUser.save();
                console.log(`   ✅ Backed up user to TempUser`);

                // Step 7: Delete user
                await User.deleteOne({ _id: user._id });
                console.log(`   ✅ Deleted user from User table`);

                console.log(`\n✅ Successfully processed user: ${user.email}`);
                successfullyProcessed.push(user.email);

            } catch (userError) {
                console.error(`\n❌ Error processing user ${user.email}:`, userError.message);
                console.error(`   Stack:`, userError.stack);
                failedUsers.push({
                    email: user.email,
                    error: userError.message,
                    stack: userError.stack
                });
                // Continue to next user instead of stopping
                continue;
            }
        }

        // Summary
        console.log('\n\n📋 CLEANUP SUMMARY');
        console.log('═══════════════════════════════════════');
        console.log(`✅ Successfully processed: ${successfullyProcessed.length}`);
        console.log(`❌ Failed: ${failedUsers.length}`);
        console.log(`📊 Total found: ${suspendedUsers.length}`);

        if (successfullyProcessed.length > 0) {
            console.log('\n✅ Successfully processed users:');
            successfullyProcessed.forEach(email => console.log(`   - ${email}`));
        }

        if (failedUsers.length > 0) {
            console.log('\n❌ Failed users:');
            failedUsers.forEach(({ email, error }) => {
                console.log(`   - ${email}: ${error}`);
            });

            // Save failed records to file
            const fs = require('fs');
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `failed-cleanup-${timestamp}.json`;
            fs.writeFileSync(filename, JSON.stringify(failedUsers, null, 2));
            console.log(`\n💾 Failed records saved to: ${filename}`);
        }

        console.log('\n🎉 Cleanup process completed!');

    } catch (error) {
        console.error('\n\n❌ FATAL ERROR:', error.message);
        console.error('Stack trace:', error.stack);
        throw error;
    }
};

// Run the script
(async () => {
    console.log('🔄 Connecting to MongoDB...');
    try {
        await connectDB();
        console.log('✅ MongoDB connected successfully!\n');
    } catch (err) {
        console.error('❌ MongoDB connection failed:', err.message);
        process.exit(1);
    }

    try {
        await cleanupSuspendedUsers();
        console.log('\n✅ Script execution completed. Closing connection...');
    } catch (error) {
        console.error('\n❌ Script failed:', error.message);
        process.exit(1);
    } finally {
        await mongoose.connection.close();
        console.log('🔌 MongoDB disconnected');
        process.exit(0);
    }
})();