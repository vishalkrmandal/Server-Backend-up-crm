const cron = require("node-cron");
const { metaApi } = require("../utils/apiClients");
const transporter = require("../config/emailTransportal");
const AccountModel = require("../models/client/Account");

const sendReport = async () => {
    console.log("Starting sendReport function...");
    try {
        // 1️⃣ Fetch all accounts with emails from DB
        const rawAccountsWithEmail = await AccountModel.find(
            { mt5Account: 564214 }
            // {}
        )
            .lean()
            .select("mt5Account -_id")
            .populate("user", "email -_id");

        console.log("Raw accounts with email from DB:", rawAccountsWithEmail);

        if (rawAccountsWithEmail.length === 0) {
            console.log("No accounts found with emails in DB.");
            return;
        }

        const allAccountsWithEmail = rawAccountsWithEmail
            .filter((acc) => acc.user && acc.user.email)
            .map((acc) => ({
                accountNumber: acc.mt5Account,
                email: acc.user.email,
            }));

        console.log("Total accounts with emails in DB:", allAccountsWithEmail.length);

        // 2️⃣ Fetch all accounts from MetaTrader API
        const metaAllAccounts = await metaApi.get(
            `/GetUserList?Manager_Index=${process.env.MANAGER_INDEX}`
        );

        if (!metaAllAccounts?.data?.lstUsers) {
            console.log("No accounts found from MetaTrader API.");
            return;
        }

        // 3️⃣ Filter MetaTrader accounts → only enabled and with positive balance
        const validAccounts = metaAllAccounts.data.lstUsers.filter(
            (account) =>
                account.Enable === 1 && account.EnableTrade === 1 && account.Balance > 0
        );
        console.log("Valid accounts from MetaTrader:", validAccounts.length);

        if (validAccounts.length === 0) {
            console.log("No valid accounts found from MetaTrader.");
            return;
        }

        // 4️⃣ Match MetaTrader accounts with DB accounts (by accountNumber)
        const validWithEmail = validAccounts.filter((account) =>
            allAccountsWithEmail.some(
                (user) => user.accountNumber === account.MT5Account.toString()
            )
        );
        console.log("Matched valid accounts with emails:", validWithEmail.length);

        // 5️⃣ Send report for each matched account
        for (const account of validWithEmail) {
            const user = allAccountsWithEmail.find(
                (user) => user.accountNumber === account.MT5Account.toString()
            );
            console.log("Processing account:", user);

            if (user) {
                // Send report logic here
                console.log(
                    `Sending report for account: ${account.MT5Account}, user email: ${user.email}`
                );
                try {
                    // Helper: format Date -> "YYYY-MM-DD HH:mm:ss"
                    const formatDateTime = (date) => {
                        const pad = (n) => String(n).padStart(2, "0");
                        return (
                            date.getFullYear() +
                            "-" +
                            pad(date.getMonth() + 1) +
                            "-" +
                            pad(date.getDate()) +
                            " " +
                            pad(date.getHours()) +
                            ":" +
                            pad(date.getMinutes()) +
                            ":" +
                            pad(date.getSeconds())
                        );
                    };

                    const now = new Date(); // current time
                    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000); // 24 hrs ago

                    const startTime = formatDateTime(yesterday);
                    const endTime = formatDateTime(now);

                    // Use in your API call
                    const metaReport = await metaApi.get(
                        `/GetReportByAccount?Manager_Index=${process.env.MANAGER_INDEX
                        }&MT5Accont=${account.MT5Account}&StartTime=${encodeURIComponent(
                            startTime
                        )}&EndTime=${encodeURIComponent(endTime)}&format=html&company=${process.env.SITE_NAME
                        }&company_email=${process.env.EMAIL_FROM}`
                    );

                    if (!metaReport?.data) {
                        console.log("No report data found from MetaTrader API.");
                        continue;
                    }

                    const mailOptions = {
                        from: `"${process.env.SITE_NAME}" <${process.env.EMAIL_FROM}>`,
                        to: user.email,
                        subject: "Your Account Report for Today",
                        html: metaReport.data,
                    };

                    await transporter.sendMail(mailOptions);
                    console.log(`Email sent to: ${user.email}`);
                } catch (error) {
                    console.error(
                        `Error sending email to ${user.email}:`,
                        error?.message || error
                    );
                }
            }
        }

        console.log("Account report cron job completed successfully!");
    } catch (error) {
        console.error("Error in sendReport:", error?.message || error);
        throw error;
    }
};

// Schedule the cron job to run daily at midnight (12:00 AM)
cron.schedule("*/1 * * * *", () => {
    console.log("Running daily account report cron job at 12 AM midnight");
    sendReport();
});

// Uncomment below line to test the function manually
// sendReport();

module.exports = { sendReport };