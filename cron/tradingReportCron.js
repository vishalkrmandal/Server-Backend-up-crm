// cron/tradingReportCron.js
const cron = require("node-cron");
const UserModel = require("../models/User");
const AccountModel = require("../models/client/Account");
const { metaApi } = require("../utils/apiClients");
const { sendTradingReport } = require("../utils/emailService");
const { generateTradingReportPDF } = require("../utils/pdfService");
const fs = require("fs").promises;
const path = require("path");

/**
 * Fetch closed trades for given accounts
 */
async function getClosedTrades(accountNumbers, startTime, endTime) {
    try {
        console.log("env", process.env.Manager_Index);
        console.log("accountNumbers", accountNumbers);
        console.log("startTime", startTime);
        console.log("endTime", endTime);

        const response = await metaApi.post("/GetCloseTradeByAccounts", {
            Manager_Index: parseInt(process.env.Manager_Index, 10),
            MT5Accounts: accountNumbers,
            StartTime: startTime,
            EndTime: endTime,
        });
        console.log("closed response", response.data);

        return response.data?.data || [];
    } catch (error) {
        console.error("Error fetching closed trades:", error.message);
        return [];
    }
}

/**
 * Fetch open trades for given accounts
 */
async function getOpenTrades(accountNumbers) {
    try {
        console.log("env", process.env.Manager_Index);
        const response = await metaApi.post("/GetOpenTradeByAccounts", {
            Manager_Index: process.env.Manager_Index,
            accounts: accountNumbers,
        });

        console.log("open response", response.data);

        // If the API returns an error or no data, return an empty array
        if (!response.data || !Array.isArray(response.data)) {
            return [];
        }

        return response.data;
    } catch (error) {
        console.error("Error fetching open trades:", error.message);
        return [];
    }
}

/**
 * Calculate trading statistics from closed trades
 */
function calculateStatistics(closedTrades) {
    const stats = {
        totalTrades: closedTrades.length,
        profitableTrades: 0,
        losingTrades: 0,
        totalProfit: 0,
        totalLoss: 0,
        netProfit: 0,
        totalCommission: 0,
        totalSwap: 0,
        largestWin: 0,
        largestLoss: 0,
        averageWin: 0,
        averageLoss: 0,
        winRate: 0,
    };

    if (closedTrades.length === 0) return stats;

    let profitSum = 0;
    let lossSum = 0;

    closedTrades.forEach((trade) => {
        const profit = parseFloat(trade.Profit || 0);
        const commission = parseFloat(trade.Commission || 0);
        const swap = parseFloat(trade.Swap || 0);

        stats.netProfit += profit;
        stats.totalCommission += commission;
        stats.totalSwap += swap;

        if (profit > 0) {
            stats.profitableTrades++;
            stats.totalProfit += profit;
            profitSum += profit;
            if (profit > stats.largestWin) stats.largestWin = profit;
        } else if (profit < 0) {
            stats.losingTrades++;
            stats.totalLoss += Math.abs(profit);
            lossSum += Math.abs(profit);
            if (Math.abs(profit) > stats.largestLoss)
                stats.largestLoss = Math.abs(profit);
        }
    });

    stats.averageWin =
        stats.profitableTrades > 0 ? profitSum / stats.profitableTrades : 0;
    stats.averageLoss = stats.losingTrades > 0 ? lossSum / stats.losingTrades : 0;
    stats.winRate =
        stats.totalTrades > 0
            ? (stats.profitableTrades / stats.totalTrades) * 100
            : 0;

    return stats;
}

/**
 * Group trades by account number
 */
function groupTradesByAccount(trades) {
    const grouped = {};
    trades.forEach((trade) => {
        const accountNum = trade.MT5Account;
        if (!grouped[accountNum]) {
            grouped[accountNum] = [];
        }
        grouped[accountNum].push(trade);
    });
    return grouped;
}

/**
 * Process and send report for a single user
 */
async function processUserReport(user) {
    try {
        console.log("user data", user);
        console.log(`Processing report for user: ${user.email}`);

        // Get all account numbers for this user
        const accounts = await AccountModel.find({ user: user._id });
        if (accounts.length === 0) {
            console.log(`No accounts found for user: ${user.email}`);
            return;
        }

        // console.log("accounts:", accounts);

        const accountNumbers = accounts.map((acc) => parseInt(acc.mt5Account, 10));

        console.log("account list:", accountNumbers);

        // Calculate date range (last 30 days)
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - 1);

        const startTime = startDate.toISOString().replace("T", " ").slice(0, 19);
        const endTime = endDate.toISOString().replace("T", " ").slice(0, 19);

        // Fetch trading data
        const [closedTrades, openTrades] = await Promise.all([
            getClosedTrades(accountNumbers, startTime, endTime),
            getOpenTrades(accountNumbers),
        ]);

        // Filter trades for this user's accounts only
        const userClosedTrades = closedTrades.filter((trade) =>
            accountNumbers.includes(trade.MT5Account)
        );
        const userOpenTrades = openTrades.filter((trade) =>
            accountNumbers.includes(trade.MT5Account)
        );

        if (userClosedTrades.length === 0 && userOpenTrades.length === 0) {
            console.log(`No trades found for user: ${user.email}`);
            return;
        }

        // Calculate statistics
        const statistics = calculateStatistics(userClosedTrades);

        // Group trades by account
        const closedTradesByAccount = groupTradesByAccount(userClosedTrades);
        const openTradesByAccount = groupTradesByAccount(userOpenTrades);

        // Calculate total balance and equity
        let totalBalance = 0;
        let totalEquity = 0;
        accounts.forEach((acc) => {
            totalBalance += acc.balance || 0;
            totalEquity += acc.equity || 0;
        });

        // Prepare data for email and PDF
        const reportData = {
            user: {
                firstName: user.firstname,  // Changed to lowercase
                lastName: user.lastname,    // Changed to lowercase
                email: user.email,
            },
            accounts: accounts.map((acc) => ({
                accountNumber: acc.mt5Account,  // Changed field name
                accountType: acc.accountType,
                balance: acc.balance,
                equity: acc.equity,
            })),
            statistics,
            closedTrades: userClosedTrades, // Limit to latest 50
            openTrades: userOpenTrades,
            closedTradesByAccount,
            openTradesByAccount,
            totalBalance,
            totalEquity,
            dateRange: {
                start: startDate.toLocaleDateString(),
                end: endDate.toLocaleDateString(),
            },
            generatedDate: new Date().toLocaleString(),
        };

        // Generate PDF
        const pdfPath = await generateTradingReportPDF(reportData);

        // Send email with PDF attachment
        await sendTradingReport(user.email, reportData, pdfPath);

        // Clean up PDF file
        await fs.unlink(pdfPath);

        console.log(`Report sent successfully to: ${user.email}`);
    } catch (error) {
        console.error(`Error processing report for ${user.email}:`, error.message);
    }
}

/**
 * Main cron job function
 */
async function runTradingReportCron() {
    try {
        console.log("Starting trading report cron job...");

        // Get all users with accounts
        const users = await UserModel.find({
            isEmailVerified: true,  // Changed field name
        }).select("_id firstname lastname email");

        // const users = await UserModel.find({
        //     isEmailVerified: true,
        //     email: "vishalmandald101@gmail.com", // Add this line for testing
        // }).select("_id firstname lastname email");

        console.log("user data", users)

        if (users.length === 0) {
            console.log("No users found");
            return;
        }

        console.log(`Found ${users.length} users to process`);

        // Process reports for all users sequentially to avoid overwhelming the API
        for (const user of users) {
            await processUserReport(user);
            // Add a small delay between users to be nice to the API
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }

        console.log("Trading report cron job completed successfully");
    } catch (error) {
        console.error("Error in trading report cron job:", error);
    }
}

/**
 * Schedule the cron job
 * Runs every day at 8:00 AM
 */
function startTradingReportCron() {
    // Schedule: "0 0 * * *" = Every day at 12:00 AM IST (6:30 PM UTC)
    // IST is UTC+5:30, so midnight IST = 18:30 UTC (previous day)
    cron.schedule("0 0 * * *", async () => {
        console.log("Trading report cron triggered at:", new Date().toISOString());
        await runTradingReportCron();
    });

    console.log("Trading report cron job scheduled (Daily at 12:00 AM IST)");
}

// Export both the scheduled cron and the manual run function
module.exports = {
    startTradingReportCron,
    runTradingReportCron, // For manual testing
};
