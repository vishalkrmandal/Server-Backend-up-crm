// Backend\utils\pdfService.js
const puppeteer = require("puppeteer");
const path = require("path");
const fs = require("fs").promises;

/**
 * Generate PDF template HTML
 */
function generatePDFHTML(data) {
    const {
        user,
        accounts,
        statistics,
        closedTrades,
        openTrades,
        totalBalance,
        totalEquity,
        dateRange,
        generatedDate,
    } = data;

    return `
<!DOCTYPE html>
<html>
<head>
    <title>Trading Report</title>
    <style>
        body {
            font-family: Tahoma, Arial, sans-serif;
            font-size: 10pt;
            margin: 1.5em;
            background-color: #fff;
        }
        h1, h2 {
            color: #003366;
        }
        h1 {
            font-size: 18pt;
            margin-bottom: 5px;
        }
        h2 {
            font-size: 14pt;
            margin-top: 20px;
            margin-bottom: 10px;
            border-bottom: 2px solid #003366;
            padding-bottom: 5px;
        }
        p {
            margin: 5px 0;
        }
        table {
            border-collapse: collapse;
            width: 100%;
            margin-bottom: 20px;
            background-color: #fff;
            font-size: 9pt;
        }
        th, td {
            border: 1px solid #ccc;
            padding: 6px;
        }
        th {
            background-color: #E5F0FC;
            color: #333;
            text-align: center;
            font-weight: bold;
        }
        td {
            text-align: right;
        }
        td:first-child, th:first-child {
            text-align: left;
        }
        tr:nth-child(even) {
            background-color: #f4f8fb;
        }
        .summary-box {
            background-color: #f4f8fb;
            padding: 10px;
            margin: 10px 0;
            border-radius: 5px;
            border-left: 4px solid #003366;
        }
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 10px;
            margin: 15px 0;
        }
        .stat-item {
            background-color: #f4f8fb;
            padding: 10px;
            border-radius: 5px;
            text-align: center;
        }
        .stat-label {
            font-size: 9pt;
            color: #666;
            margin-bottom: 5px;
        }
        .stat-value {
            font-size: 14pt;
            font-weight: bold;
            color: #003366;
        }
        .positive {
            color: #28a745;
        }
        .negative {
            color: #dc3545;
        }
        .footer {
            text-align: center;
            font-size: 9pt;
            color: #666;
            margin-top: 30px;
            border-top: 1px solid #ccc;
            padding-top: 10px;
        }
        .page-break {
            page-break-after: always;
        }
    </style>
</head>
<body>
    <h1>${process.env.SITE_NAME}</h1>
    
    <p><b>Name:</b> ${user.firstName} ${user.lastName}</p>
    <p><b>Email:</b> ${user.email}</p>
    <p><b>Period:</b> ${dateRange.start} - ${dateRange.end}</p>
    <p><b>Date Generated:</b> ${generatedDate}</p>

    <h2>Account Summary</h2>
    <table>
        <tr>
            <th>Account Number</th>
            <th>Account Type</th>
            <th>Balance</th>
            <th>Equity</th>
        </tr>
        ${accounts
            .map(
                (acc) => `
            <tr>
                <td>${acc.accountNumber}</td>
                <td>${acc.accountType}</td>
                <td>$${acc.balance.toFixed(2)}</td>
                <td>$${acc.equity.toFixed(2)}</td>
            </tr>
        `
            )
            .join("")}
        <tr style="font-weight: bold; background-color: #E5F0FC;">
            <td colspan="2">Total</td>
            <td>$${totalBalance.toFixed(2)}</td>
            <td>$${totalEquity.toFixed(2)}</td>
        </tr>
    </table>

    <h2>Trading Statistics</h2>
    <div class="stats-grid">
        <div class="stat-item">
            <div class="stat-label">Net Profit/Loss</div>
            <div class="stat-value ${statistics.netProfit >= 0 ? "positive" : "negative"
        }">
                ${statistics.netProfit >= 0 ? "+" : ""
        }$${statistics.netProfit.toFixed(2)}
            </div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Total Trades</div>
            <div class="stat-value">${statistics.totalTrades}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Win Rate</div>
            <div class="stat-value">${statistics.winRate.toFixed(1)}%</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Winning Trades</div>
            <div class="stat-value positive">${statistics.profitableTrades
        }</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Losing Trades</div>
            <div class="stat-value negative">${statistics.losingTrades}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Total Profit</div>
            <div class="stat-value positive">$${statistics.totalProfit.toFixed(
            2
        )}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Total Loss</div>
            <div class="stat-value negative">-$${statistics.totalLoss.toFixed(
            2
        )}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Largest Win</div>
            <div class="stat-value positive">$${statistics.largestWin.toFixed(
            2
        )}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Largest Loss</div>
            <div class="stat-value negative">-$${statistics.largestLoss.toFixed(
            2
        )}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Average Win</div>
            <div class="stat-value">$${statistics.averageWin.toFixed(2)}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Average Loss</div>
            <div class="stat-value">$${statistics.averageLoss.toFixed(2)}</div>
        </div>
        <div class="stat-item">
            <div class="stat-label">Commission</div>
            <div class="stat-value">$${statistics.totalCommission.toFixed(
            2
        )}</div>
        </div>
    </div>

    ${closedTrades.length > 0 ? '<div class="page-break"></div>' : ""}

    <h2>Closed Positions</h2>
    ${closedTrades.length > 0
            ? `
    <table>
        <tr>
            <th>Open Time</th>
            <th>Close Time</th>
            <th>Account</th>
            <th>Symbol</th>
            <th>Type</th>
            <th>Volume</th>
            <th>Open Price</th>
            <th>Close Price</th>
            <th>Commission</th>
            <th>Swap</th>
            <th>Profit</th>
        </tr>
        ${closedTrades
                .map(
                    (trade) => `
            <tr>
                <td>${trade.Open_Time || "N/A"}</td>
                <td>${trade.Close_Time || "N/A"}</td>
                <td>${trade.MT5Account}</td>
                <td>${trade.Symbol}</td>
                <td>${trade.oBSFlag === 1 ? "Buy" : "Sell"}</td>
                <td>${trade.Lot}</td>
                <td>${trade.Open_Price.toFixed(5)}</td>
                <td>${trade.Close_Price.toFixed(5)}</td>
                <td>$${trade.Commission.toFixed(2)}</td>
                <td>$${trade.Swap.toFixed(2)}</td>
                <td class="${trade.Profit >= 0 ? "positive" : "negative"}">
                    ${trade.Profit >= 0 ? "+" : ""}$${trade.Profit.toFixed(2)}
                </td>
            </tr>
        `
                )
                .join("")}
    </table>
    `
            : "<p>No closed trades in this period.</p>"
        }

    ${openTrades.length > 0 ? '<div class="page-break"></div>' : ""}

    <h2>Open Positions</h2>
    ${openTrades.length > 0
            ? `
    <table>
        <tr>
            <th>Open Time</th>
            <th>Account</th>
            <th>Symbol</th>
            <th>Type</th>
            <th>Volume</th>
            <th>Open Price</th>
            <th>Current Price</th>
            <th>SL</th>
            <th>TP</th>
            <th>Profit</th>
        </tr>
        ${openTrades
                .map(
                    (trade) => `
            <tr>
                <td>${trade.Open_Time || "N/A"}</td>
                <td>${trade.MT5Account}</td>
                <td>${trade.Symbol}</td>
                <td>${trade.BUY_SELL === 0 ? "Buy" : "Sell"}</td>
                <td>${trade.Lot}</td>
                <td>${trade.Open_Price.toFixed(5)}</td>
                <td>${trade.Price_Current.toFixed(5)}</td>
                <td>${trade.Stop_Loss || "0.0"}</td>
                <td>${trade.Target_Price || "0.0"}</td>
                <td class="${trade.Profit >= 0 ? "positive" : "negative"}">
                    ${trade.Profit >= 0 ? "+" : ""}$${trade.Profit.toFixed(2)}
                </td>
            </tr>
        `
                )
                .join("")}
    </table>
    `
            : "<p>No open positions.</p>"
        }

    <div class="footer">
        <p>Report generated by <b>${process.env.SITE_NAME}</b></p>
        <p>For inquiries, contact <a href="mailto:${process.env.EMAIL_FROM
        }">${process.env.EMAIL_FROM}</a></p>
        <p>Powered by ${process.env.SITE_NAME} Reporting System</p>
    </div>
</body>
</html>
`;
}

/**
 * Generate trading report PDF
 */
async function generateTradingReportPDF(reportData) {
    let browser;
    try {
        // Ensure temp directory exists
        const tempDir = path.join(__dirname, "..", "temp");
        await fs.mkdir(tempDir, { recursive: true });

        // Generate filename
        const timestamp = Date.now();
        const pdfPath = path.join(
            tempDir,
            `trading_report_${reportData.user.email}_${timestamp}.pdf`
        );

        // Launch browser
        browser = await puppeteer.launch({
            headless: "new",
            args: ["--no-sandbox", "--disable-setuid-sandbox"],
        });

        const page = await browser.newPage();

        // Generate HTML content
        const htmlContent = generatePDFHTML(reportData);

        // Set content
        await page.setContent(htmlContent, {
            waitUntil: "networkidle0",
        });

        // Generate PDF
        await page.pdf({
            path: pdfPath,
            format: "A4",
            printBackground: true,
            margin: {
                top: "20mm",
                right: "15mm",
                bottom: "20mm",
                left: "15mm",
            },
        });

        await browser.close();

        console.log(`PDF generated: ${pdfPath}`);
        return pdfPath;
    } catch (error) {
        if (browser) {
            await browser.close();
        }
        console.error("Error generating PDF:", error.message);
        throw error;
    }
}

module.exports = {
    generateTradingReportPDF,
    generatePDFHTML,
};
