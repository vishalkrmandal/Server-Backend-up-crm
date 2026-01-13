// Backend/services/tradeSyncService.js - Updated with balance management
const axios = require('axios');
const IBClosedTrades = require('../models/IBClosedTrade');
const Account = require('../models/client/Account');
const IBCommission = require('../models/IBCommission');
const IBClientConfiguration = require('../models/client/IBClientConfiguration');
const IBAdminConfiguration = require('../models/admin/IBAdminConfiguration');
const Group = require('../models/Group');
const User = require('../models/User');
const TradeProfitIncentive = require('../models/TradeProfitIncentive');
const Wallet = require('../models/Wallet');
const { metaApi } = require('../api/metaApi');
require('dotenv').config();

class TradeSyncService {
    constructor() {
        this.isProcessing = false;
        this.lastSyncTime = new Date();
        this.managerIndexes = [parseInt(process.env.Manager_Index)];
        this.apiBaseUrl = process.env.MT5_API_URL || 'https://api2.infoapi.biz/api/mt5';

        this.syncModes = {
            INITIAL_SETUP: 365,
            REGULAR_SYNC: 1,
            MANUAL_RANGE: null
        };

        this.currentSyncMode = 'INITIAL_SETUP';
    }

    async startAutoSync() {
        console.log('🔄 Starting automated trade sync service...');
        console.log(`📅 Current sync mode: ${this.currentSyncMode}`);

        await this.syncTrades();

        setInterval(async () => {
            try {
                await this.syncTrades();
            } catch (error) {
                console.error('❌ Auto sync error:', error);
            }
        }, 30000);
    }

    setSyncMode(mode, customDays = null) {
        this.currentSyncMode = mode;
        if (mode === 'MANUAL_RANGE' && customDays) {
            this.syncModes.MANUAL_RANGE = customDays;
        }
        console.log(`🔧 Sync mode changed to: ${mode}`);
    }

    switchToRegularSync() {
        this.currentSyncMode = 'REGULAR_SYNC';
        console.log('🔄 Switched to regular sync mode (24 hours)');
    }

    async syncTrades() {
        if (this.isProcessing) {
            console.log('⏳ Sync already in progress, skipping...');
            return;
        }

        this.isProcessing = true;
        const batchId = `batch_${Date.now()}`;

        try {
            console.log('🔄 Starting trade sync at:', new Date().toISOString());
            console.log(`📅 Sync mode: ${this.currentSyncMode}`);

            const accounts = await Account.find({}).populate('user', 'firstname lastname email');
            const validMT5Accounts = accounts.map(acc => acc.mt5Account);

            if (validMT5Accounts.length === 0) {
                console.log('⚠️ No valid MT5 accounts found');
                return;
            }

            console.log(`📊 Found ${validMT5Accounts.length} valid MT5 accounts`);

            let allNewTrades = [];

            for (const managerIndex of this.managerIndexes) {
                const trades = await this.fetchTradesFromAPI(managerIndex);
                if (trades && trades.length > 0) {
                    const validTrades = trades.filter(trade =>
                        validMT5Accounts.includes(trade.MT5Account.toString())
                    );
                    allNewTrades = allNewTrades.concat(validTrades);
                }
            }

            if (allNewTrades.length === 0) {
                console.log('✅ No new trades found');
                return;
            }

            console.log(`📈 Found ${allNewTrades.length} potential new trades`);

            const storedTrades = await this.processAndStoreTrades(allNewTrades);

            if (storedTrades.length > 0) {
                console.log(`💾 Stored ${storedTrades.length} new trades`);
                await this.calculateCommissions(storedTrades, batchId);

                if (this.currentSyncMode === 'INITIAL_SETUP' && storedTrades.length < 100) {
                    console.log('💡 Consider switching to regular sync mode with: tradeSyncService.switchToRegularSync()');
                }
            }

            this.lastSyncTime = new Date();
            console.log('✅ Trade sync completed successfully');

        } catch (error) {
            console.error('❌ Trade sync error:', error);
        } finally {
            this.isProcessing = false;
        }
    }

    async fetchTradesFromAPI(managerIndex) {
        try {
            const endTime = new Date();
            let daysToFetch;

            switch (this.currentSyncMode) {
                case 'INITIAL_SETUP':
                    daysToFetch = this.syncModes.INITIAL_SETUP;
                    break;
                case 'REGULAR_SYNC':
                    daysToFetch = this.syncModes.REGULAR_SYNC;
                    break;
                case 'MANUAL_RANGE':
                    daysToFetch = this.syncModes.MANUAL_RANGE;
                    break;
                default:
                    daysToFetch = 1;
            }

            const startTime = new Date(endTime.getTime() - (daysToFetch * 24 * 60 * 60 * 1000));

            const startTimeStr = this.formatDateForAPI(startTime);
            const endTimeStr = this.formatDateForAPI(endTime);

            const url = `/GetCloseTradeAllUsers`;
            const params = {
                Manager_Index: managerIndex,
                StartTime: startTimeStr,
                EndTime: endTimeStr
            };

            console.log(`📡 Fetching trades from API for Manager ${managerIndex}...`);
            console.log(`📅 Time range: ${startTimeStr} to ${endTimeStr} (${daysToFetch} days - ${this.currentSyncMode} mode)`);

            const response = await metaApi.get(url, {
                params,
                // timeout: 30000
            });

            if (response.data && Array.isArray(response.data)) {
                console.log(`📊 API returned ${response.data.length} trades for Manager ${managerIndex}`);
                return response.data;
            }

            return [];
        } catch (error) {
            console.error(`❌ API fetch error for Manager ${managerIndex}:`, error.message);
            return [];
        }
    }

    formatDateForAPI(date) {
        return date.toISOString()
            .replace('T', ' ')
            .replace(/\.\d{3}Z$/, '');
    }

    async processAndStoreTrades(apiTrades) {
        const storedTrades = [];

        for (const apiTrade of apiTrades) {
            try {
                const existingTrade = await IBClosedTrades.findOne({
                    positionId: apiTrade.PositionId.toString()
                });

                if (existingTrade) {
                    continue;
                }

                const tradeData = {
                    mt5Account: apiTrade.MT5Account.toString(),
                    positionId: apiTrade.PositionId.toString(),
                    ticket: apiTrade.Ticket.toString(),
                    symbol: apiTrade.Symbol,
                    openTime: this.parseAPIDate(apiTrade.Open_Time),
                    closeTime: this.parseAPIDate(apiTrade.Close_Time),
                    openPrice: parseFloat(apiTrade.Open_Price),
                    closePrice: parseFloat(apiTrade.Close_Price),
                    profit: parseFloat(apiTrade.Profit),
                    volume: parseFloat(apiTrade.Lot),
                    commission: parseFloat(apiTrade.Commission || 0),
                    swap: parseFloat(apiTrade.Swap || 0),
                    comment: apiTrade.Comment || '',
                    stopLoss: parseFloat(apiTrade.Stop_Loss || 0),
                    targetPrice: parseFloat(apiTrade.Target_Price || 0),
                    taxes: parseFloat(apiTrade.Taxes || 0),
                    oBSFlag: parseInt(apiTrade.oBSFlag || 0),
                    uPosStatus: parseInt(apiTrade.uPosStatus || 0),
                    uTradeFlag: parseInt(apiTrade.uTradeFlag || 0),
                    timestamp: parseInt(apiTrade.Timestamp),
                    openTimeSec: parseInt(apiTrade.Open_Time_Sec),
                    commissionProcessed: false
                };

                const savedTrade = await IBClosedTrades.create(tradeData);
                storedTrades.push(savedTrade);

                console.log(`💾 Stored trade: ${savedTrade.symbol} - ${savedTrade.mt5Account} - $${savedTrade.profit}`);

            } catch (error) {
                console.error('❌ Error processing trade:', error);
            }
        }

        return storedTrades;
    }

    parseAPIDate(dateString) {
        const [datePart, timePart] = dateString.split(' ');
        const [year, month, day] = datePart.split('.');
        const formattedDate = `${year}-${month}-${day} ${timePart}`;
        return new Date(formattedDate);
    }

    async calculateCommissions(trades, batchId) {
        console.log(`💰 Calculating commissions and trade profit incentives for ${trades.length} trades...`);

        const balanceUpdates = new Map(); // For IB commission balance updates
        const tradeProfitBalanceUpdates = new Map(); // For trade profit incentive balance updates

        for (const trade of trades) {
            try {
                console.log(`🔄 Processing trade ${trade._id} for MT5 account: ${trade.mt5Account}`);

                // Process IB commissions (existing logic)
                const commissions = await this.processTradeCommissions(trade, batchId);

                // Collect IB commission balance updates
                if (commissions && commissions.length > 0) {
                    for (const commission of commissions) {
                        const ibConfigId = commission.ibConfigurationId.toString();
                        if (!balanceUpdates.has(ibConfigId)) {
                            balanceUpdates.set(ibConfigId, 0);
                        }
                        balanceUpdates.set(ibConfigId, balanceUpdates.get(ibConfigId) + commission.commissionAmount);
                    }
                }

                // Process Trade Profit Incentives (NEW)
                if (trade.profit > 0) {
                    console.log(`💹 Trade is profitable ($${trade.profit.toFixed(2)}), processing trade profit incentives...`);
                    const tradeProfitIncentives = await this.processTradeProfitIncentives(trade);

                    // Collect trade profit balance updates
                    if (tradeProfitIncentives && tradeProfitIncentives.length > 0) {
                        for (const incentive of tradeProfitIncentives) {
                            const userId = incentive.beneficiaryUserId.toString();
                            if (!tradeProfitBalanceUpdates.has(userId)) {
                                tradeProfitBalanceUpdates.set(userId, 0);
                            }
                            tradeProfitBalanceUpdates.set(userId, tradeProfitBalanceUpdates.get(userId) + incentive.incentiveAmount);
                        }
                    }
                } else {
                    console.log(`📉 Trade is not profitable ($${trade.profit.toFixed(2)}), skipping trade profit incentives`);
                }

                await IBClosedTrades.findByIdAndUpdate(trade._id, {
                    commissionProcessed: true,
                    processedAt: new Date()
                });

            } catch (error) {
                console.error(`❌ Error calculating commission for trade ${trade._id}:`, error);
            }
        }

        // Update IB balances in batch
        await this.updateIBBalances(balanceUpdates);

        // Update Trade Profit Incentive balances in batch (NEW)
        await this.updateTradeProfitBalances(tradeProfitBalanceUpdates);

        // Confirm commission statuses in batch
        await this.confirmCommissions(batchId);
    }

    async updateIBBalances(balanceUpdates) {
        console.log(`💳 Updating IB balances for ${balanceUpdates.size} configurations...`);

        for (const [ibConfigId, amount] of balanceUpdates) {
            try {
                const result = await IBClientConfiguration.findByIdAndUpdate(
                    ibConfigId,
                    { $inc: { IBbalance: amount } },
                    { new: true }
                );

                if (result) {
                    console.log(`💰 Added ${amount.toFixed(4)} to IB config ${ibConfigId} (New balance: ${result.IBbalance.toFixed(4)})`);
                } else {
                    console.error(`❌ Failed to update balance for IB config ${ibConfigId} - config not found`);
                }
            } catch (error) {
                console.error(`❌ Error updating balance for ${ibConfigId}:`, error);
            }
        }
    }

    async processTradeProfitIncentives(trade) {
        const account = await Account.findOne({ mt5Account: trade.mt5Account })
            .populate('user');

        if (!account || !account.user) {
            console.log(`⚠️ No account/user found for MT5 account: ${trade.mt5Account}`);
            return [];
        }

        const clientIBConfig = await IBClientConfiguration.findOne({
            userId: account.user._id
        });

        if (!clientIBConfig) {
            console.log(`⚠️ No IB configuration found for user: ${account.user.email}`);
            return [];
        }

        const hierarchy = await this.getHierarchyChain(clientIBConfig);

        if (hierarchy.length === 0) {
            console.log(`⚠️ No hierarchy found for user: ${account.user.email}`);
            return [];
        }

        console.log(`💹 Processing trade profit incentives for ${hierarchy.length} levels`);

        // Define incentive percentages by level
        const incentivePercentages = {
            1: 0.10,   // 10%
            2: 0.05,   // 5%
            3: 0.03,   // 3%
            4: 0.02,   // 2%
            5: 0.02,   // 2%
            6: 0.008,  // 0.8%
            7: 0.008,  // 0.8%
            8: 0.008,  // 0.8%
            9: 0.008,  // 0.8%
            10: 0.008, // 0.8%
            11: 0.008, // 0.8%
            12: 0.008, // 0.8%
            13: 0.008, // 0.8%
            14: 0.008, // 0.8%
            15: 0.008  // 0.8%
        };

        const createdIncentives = [];

        for (let i = 0; i < hierarchy.length && i < 15; i++) {
            const ibConfig = hierarchy[i];
            const level = i + 1;
            const percentage = incentivePercentages[level];

            if (!percentage) continue;

            try {
                const incentiveAmount = trade.profit * percentage;

                console.log(`💰 Creating trade profit incentive: Level ${level} - ${percentage * 100}% of $${trade.profit.toFixed(2)} = $${incentiveAmount.toFixed(4)} for ${ibConfig.userId.email}`);

                const incentive = await this.createTradeProfitIncentiveRecord(
                    trade,
                    account,
                    ibConfig,
                    level,
                    percentage,
                    incentiveAmount
                );

                if (incentive) {
                    createdIncentives.push(incentive);
                }
            } catch (error) {
                console.error(`❌ Error creating trade profit incentive for level ${level}:`, error);
            }
        }

        return createdIncentives;
    }

    async createTradeProfitIncentiveRecord(trade, account, ibConfig, level, percentage, incentiveAmount) {
        try {
            const existingIncentive = await TradeProfitIncentive.findOne({
                tradeId: trade._id,
                beneficiaryUserId: ibConfig.userId._id,
                level: level
            });

            if (existingIncentive) {
                console.log(`ℹ️ Trade profit incentive already exists for trade ${trade._id}, beneficiary ${ibConfig.userId.email}, level ${level}`);
                return existingIncentive;
            }

            const incentiveData = {
                tradeId: trade._id,
                beneficiaryUserId: ibConfig.userId._id,
                beneficiaryIBConfigId: ibConfig._id,
                traderUserId: account.user._id,
                traderMT5Account: trade.mt5Account,
                level: level,
                profitAmount: trade.profit,
                incentivePercentage: percentage * 100, // Store as percentage (e.g., 10 for 10%)
                incentiveAmount: incentiveAmount,
                symbol: trade.symbol,
                openTime: trade.openTime,
                closeTime: trade.closeTime,
                status: 'confirmed'
            };

            const incentive = await TradeProfitIncentive.create(incentiveData);

            console.log(`💹 ✅ Created trade profit incentive: $${incentiveAmount.toFixed(4)} for ${ibConfig.userId.email} (Level ${level})`);

            return incentive;

        } catch (error) {
            if (error.code === 11000) {
                console.log(`ℹ️ Trade profit incentive already exists (duplicate prevented)`);
                return null;
            }
            throw error;
        }
    }

    async updateTradeProfitBalances(balanceUpdates) {
        console.log(`💳 Updating trade profit incentive balances for ${balanceUpdates.size} users...`);


        for (const [userId, amount] of balanceUpdates) {
            try {
                let wallet = await Wallet.findOne({ userId });

                if (!wallet) {
                    // Create wallet if doesn't exist
                    wallet = await Wallet.create({
                        userId,
                        depositIncentiveBalance: 0,
                        tradeProfitIncentiveBalance: amount,
                        botxIncentiveBalance: 0
                    });
                    console.log(`💰 Created wallet and added ${amount.toFixed(4)} to trade profit balance for user ${userId}`);
                } else {
                    // Update existing wallet
                    wallet.tradeProfitIncentiveBalance += amount;
                    await wallet.save();
                    console.log(`💰 Added ${amount.toFixed(4)} to trade profit balance for user ${userId} (New balance: ${wallet.tradeProfitIncentiveBalance.toFixed(4)})`);
                }
            } catch (error) {
                console.error(`❌ Error updating trade profit balance for ${userId}:`, error);
            }
        }
    }

    async confirmCommissions(batchId) {
        try {
            const result = await IBCommission.updateMany(
                { batchId: batchId, status: 'pending' },
                { status: 'confirmed' }
            );
            console.log(`✅ Confirmed ${result.modifiedCount} commissions for batch ${batchId}`);
        } catch (error) {
            console.error(`❌ Error confirming commissions for batch ${batchId}:`, error);
        }
    }

    async processTradeCommissions(trade, batchId) {
        const account = await Account.findOne({ mt5Account: trade.mt5Account })
            .populate('user');

        if (!account || !account.user) {
            console.log(`⚠️ No account/user found for MT5 account: ${trade.mt5Account}`);
            return [];
        }

        console.log(`👤 Found account for user: ${account.user.email}, group: ${account.groupName}`);

        const clientIBConfig = await IBClientConfiguration.findOne({
            userId: account.user._id
        });

        if (!clientIBConfig) {
            console.log(`⚠️ No IB configuration found for user: ${account.user.email}`);
            return [];
        }

        console.log(`🔗 Found IB config for user: ${account.user.email}, level: ${clientIBConfig.level}, parent: ${clientIBConfig.parent ? 'Yes' : 'No'}`);

        const hierarchy = await this.getHierarchyChain(clientIBConfig);

        if (hierarchy.length === 0) {
            console.log(`⚠️ No hierarchy found for user: ${account.user.email} (this user is likely at the top level with no parents)`);
            return [];
        }

        console.log(`🔗 Processing hierarchy chain of ${hierarchy.length} levels for user: ${account.user.email}`);

        const createdCommissions = [];

        for (let i = 0; i < hierarchy.length; i++) {
            const ibConfig = hierarchy[i];
            const level = i + 1;

            try {
                console.log(`💰 Creating commission for level ${level}, IB: ${ibConfig.userId.email}`);
                const commission = await this.createCommissionRecord(
                    trade,
                    account,
                    ibConfig,
                    level,
                    batchId
                );
                if (commission) {
                    createdCommissions.push(commission);
                }
            } catch (error) {
                console.error(`❌ Error creating commission record for level ${level}:`, error);
            }
        }

        return createdCommissions;
    }

    async getHierarchyChain(clientIBConfig) {
        const hierarchy = [];
        let currentConfig = clientIBConfig;

        console.log(`🔍 Building hierarchy chain starting from user ID: ${clientIBConfig.userId}`);

        while (currentConfig && currentConfig.parent) {
            const parentConfig = await IBClientConfiguration.findById(currentConfig.parent)
                .populate('userId', 'firstname lastname email');

            if (parentConfig) {
                console.log(`📈 Found parent: ${parentConfig.userId.email}, level: ${parentConfig.level}`);
                hierarchy.push(parentConfig);
                currentConfig = parentConfig;
            } else {
                console.log(`⚠️ Parent config not found for ID: ${currentConfig.parent}`);
                break;
            }
        }

        console.log(`📊 Final hierarchy chain length: ${hierarchy.length}`);
        return hierarchy;
    }

    async createCommissionRecord(trade, account, ibConfig, level, batchId) {
        try {
            const existingCommission = await IBCommission.findOne({
                tradeId: trade._id,
                ibUserId: ibConfig.userId._id,
                level: level
            });

            if (existingCommission) {
                console.log(`ℹ️ Commission already exists for trade ${trade._id}, IB ${ibConfig.userId.email}, level ${level}`);
                return existingCommission;
            }

            console.log(`🔍 Looking for group with value: ${account.groupName}`);
            const group = await Group.findOne({ value: account.groupName });

            if (!group) {
                console.log(`⚠️ No group found for groupName: ${account.groupName}`);
                const allGroups = await Group.find({}, 'name value');
                console.log(`📋 Available groups:`, allGroups.map(g => `${g.name} (${g.value})`));
                return null;
            }

            console.log(`✅ Found group: ${group.name} (${group.value})`);

            console.log(`🔍 Looking for admin config - Group ID: ${group._id}, Level: ${level}`);
            const adminConfig = await IBAdminConfiguration.findOne({
                groupId: group._id,
                level: level
            });

            if (!adminConfig) {
                console.log(`⚠️ No admin configuration found for group: ${group.name}, level: ${level}`);
                const allAdminConfigs = await IBAdminConfiguration.find({ groupId: group._id });
                console.log(`📋 Available admin configs for this group:`, allAdminConfigs.map(ac => `Level ${ac.level}: $${ac.bonusPerLot}/lot`));
                return null;
            }

            console.log(`✅ Found admin config: Level ${adminConfig.level}, Bonus: $${adminConfig.bonusPerLot}/lot`);

            const commissionAmount = adminConfig.bonusPerLot * trade.volume;

            console.log(`💵 Calculating commission: $${adminConfig.bonusPerLot} × ${trade.volume} lots = $${commissionAmount}`);

            const commissionData = {
                tradeId: trade._id,
                clientId: account.user._id,
                clientMT5Account: trade.mt5Account,
                ibUserId: ibConfig.userId._id,
                ibConfigurationId: ibConfig._id,
                level: level,
                bonusPerLot: adminConfig.bonusPerLot,
                volume: trade.volume,
                commissionAmount: commissionAmount,
                symbol: trade.symbol,
                profit: trade.profit,
                openTime: trade.openTime,
                closeTime: trade.closeTime,
                openPrice: trade.openPrice,
                closePrice: trade.closePrice,
                baseAmount: Math.abs(trade.profit),
                groupName: account.groupName,
                status: 'pending', // Changed to pending initially
                batchId: batchId
            };

            const commission = await IBCommission.create(commissionData);

            console.log(`💰 ✅ Created commission: $${commissionAmount.toFixed(4)} for ${ibConfig.userId.email} (Level ${level})`);

            return commission;

        } catch (error) {
            if (error.code === 11000) {
                console.log(`ℹ️ Commission already exists (duplicate prevented) for trade ${trade._id}, IB ${ibConfig.userId.email}, level ${level}`);
                return null;
            }
            throw error;
        }
    }

    getSyncStatus() {
        return {
            isProcessing: this.isProcessing,
            lastSyncTime: this.lastSyncTime,
            nextSyncIn: this.isProcessing ? 'Processing...' : '10 seconds',
            syncMode: this.currentSyncMode,
            daysRange: this.syncModes[this.currentSyncMode]
        };
    }

    async processDateRange(startDate, endDate) {
        console.log(`🔄 Manual processing for date range: ${startDate} to ${endDate}`);

        const customDays = Math.ceil((new Date(endDate) - new Date(startDate)) / (1000 * 60 * 60 * 24));
        this.setSyncMode('MANUAL_RANGE', customDays);

        await this.syncTrades();

        this.setSyncMode('INITIAL_SETUP');
    }
}

module.exports = new TradeSyncService();