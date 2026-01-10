// Backend/services/tradeSyncService.js - COMPLETE OPTIMIZED VERSION (FIXED)
const axios = require('axios');
const pLimit = require('p-limit');
const os = require('os');
const IBClosedTrades = require('../models/IBClosedTrade');
const Account = require('../models/client/Account');
const IBCommission = require('../models/IBCommission');
const IBClientConfiguration = require('../models/client/IBClientConfiguration');
const IBAdminConfiguration = require('../models/admin/IBAdminConfiguration');
const Group = require('../models/Group');
const User = require('../models/User');
const { metaApi } = require('../api/metaApi');
require('dotenv').config();

class TradeSyncService {
    constructor() {
        this.isProcessing = false;
        this.lastSyncTime = new Date();
        this.managerIndexes = [parseInt(process.env.Manager_Index)];

        // ✅ DYNAMIC: Auto-detect server capabilities
        this.cpuCores = os.cpus().length;
        this.totalMemory = os.totalmem();
        this.freeMemory = os.freemem();

        // ✅ MULTI-INSTANCE AWARE: Divide resources among instances
        const estimatedInstances = parseInt(process.env.ESTIMATED_INSTANCES) || 12;
        this.maxConcurrency = this.calculateMaxConcurrency(estimatedInstances);

        this.syncModes = {
            INITIAL_SETUP: 365,
            REGULAR_SYNC: 1,
            MANUAL_RANGE: null
        };

        this.currentSyncMode = 'INITIAL_SETUP';

        // ✅ Turbo mode
        this.turboMode = process.env.TURBO_MODE === 'true';
        if (this.turboMode) {
            this.maxConcurrency = Math.floor(this.maxConcurrency * 1.5);
            console.log(`🔥 TURBO MODE ENABLED`);
        }

        // ✅ DYNAMIC: Calculate optimal chunk sizes
        this.chunkSizes = this.calculateOptimalChunkSizes();

        this.logServerInfo(estimatedInstances);
    }

    calculateMaxConcurrency(estimatedInstances) {
        const coresPerInstance = Math.max(1, Math.floor(this.cpuCores / estimatedInstances));

        if (coresPerInstance <= 1) {
            return 2;
        } else if (coresPerInstance <= 2) {
            return 3;
        } else {
            return Math.floor(coresPerInstance * 1.5);
        }
    }

    calculateOptimalChunkSizes() {
        const freeGB = this.freeMemory / (1024 * 1024 * 1024);

        let tradeChunkBase, commissionBatchBase;

        if (freeGB < 1) {
            tradeChunkBase = 500;
            commissionBatchBase = 1000;
        } else if (freeGB < 2) {
            tradeChunkBase = 1000;
            commissionBatchBase = 2000;
        } else if (freeGB < 4) {
            tradeChunkBase = 2000;
            commissionBatchBase = 5000;
        } else {
            tradeChunkBase = 5000;
            commissionBatchBase = 10000;
        }

        return {
            small: Math.floor(tradeChunkBase * 0.4),
            medium: Math.floor(tradeChunkBase * 0.6),
            large: tradeChunkBase,
            ultraLarge: Math.floor(tradeChunkBase * 1.5),
            commissionSmall: Math.floor(commissionBatchBase * 0.25),
            commissionMedium: Math.floor(commissionBatchBase * 0.5),
            commissionLarge: commissionBatchBase,
            commissionUltra: Math.floor(commissionBatchBase * 1.5)
        };
    }

    logServerInfo(estimatedInstances) {
        const memoryGB = (this.totalMemory / (1024 * 1024 * 1024)).toFixed(2);
        const freeGB = (this.freeMemory / (1024 * 1024 * 1024)).toFixed(2);
        const usedGB = (memoryGB - freeGB).toFixed(2);

        console.log('\n🚀 ═══════════════════════════════════════════════════');
        console.log('🚀 TradeSyncService initialized (DYNAMIC MODE)');
        console.log('🚀 ═══════════════════════════════════════════════════');
        console.log(`📊 Server Specs:`);
        console.log(`   • CPU Cores: ${this.cpuCores} (shared with ${estimatedInstances} instances)`);
        console.log(`   • Total Memory: ${memoryGB} GB`);
        console.log(`   • Used Memory: ${usedGB} GB`);
        console.log(`   • Free Memory: ${freeGB} GB`);
        console.log(`   • Max Concurrency: ${this.maxConcurrency} threads`);
        console.log(`   • Turbo Mode: ${this.turboMode ? 'ENABLED' : 'DISABLED'}`);
        console.log(`📦 Chunk Sizes:`);
        console.log(`   • Small: ${this.chunkSizes.small} trades`);
        console.log(`   • Medium: ${this.chunkSizes.medium} trades`);
        console.log(`   • Large: ${this.chunkSizes.large} trades`);
        console.log('🚀 ═══════════════════════════════════════════════════\n');
    }

    getAdaptiveConfig(tradeCount) {
        const baseConcurrency = Math.max(1, Math.floor(this.maxConcurrency * 0.5));
        const midConcurrency = Math.max(2, Math.floor(this.maxConcurrency * 0.75));
        const maxConcurrency = this.maxConcurrency;

        if (tradeCount <= 10) {
            return {
                useChunking: false,
                useBulkCommissions: false,
                useDetailedLogs: true,
                concurrency: 1,
                strategy: 'sequential',
                description: 'Sequential with logs (1-10 trades)'
            };
        } else if (tradeCount <= 100) {
            return {
                useChunking: false,
                useBulkCommissions: true,
                useDetailedLogs: true,
                concurrency: baseConcurrency,
                commissionBatchSize: this.chunkSizes.commissionSmall,
                strategy: 'small-bulk',
                description: 'Small bulk with logs (11-100 trades)'
            };
        } else if (tradeCount <= 1000) {
            return {
                useChunking: false,
                useBulkCommissions: true,
                useDetailedLogs: false,
                concurrency: midConcurrency,
                commissionBatchSize: this.chunkSizes.commissionMedium,
                strategy: 'medium-bulk',
                description: 'Medium bulk (101-1K trades)'
            };
        } else if (tradeCount <= 10000) {
            return {
                useChunking: true,
                useBulkCommissions: true,
                useDetailedLogs: false,
                concurrency: midConcurrency,
                tradeChunkSize: this.chunkSizes.small,
                commissionBatchSize: this.chunkSizes.commissionMedium,
                strategy: 'chunked',
                description: 'Chunked processing (1K-10K trades)'
            };
        } else if (tradeCount <= 50000) {
            return {
                useChunking: true,
                useBulkCommissions: true,
                useDetailedLogs: false,
                concurrency: maxConcurrency,
                tradeChunkSize: this.chunkSizes.medium,
                commissionBatchSize: this.chunkSizes.commissionLarge,
                strategy: 'large-chunked',
                description: 'Large-scale chunked (10K-50K trades)'
            };
        } else if (tradeCount <= 200000) {
            return {
                useChunking: true,
                useBulkCommissions: true,
                useDetailedLogs: false,
                concurrency: maxConcurrency,
                tradeChunkSize: this.chunkSizes.large,
                commissionBatchSize: this.chunkSizes.commissionUltra,
                strategy: 'ultra-large',
                description: 'Ultra-large chunked (50K-200K trades)'
            };
        } else {
            return {
                useChunking: true,
                useBulkCommissions: true,
                useDetailedLogs: false,
                concurrency: maxConcurrency,
                tradeChunkSize: this.chunkSizes.ultraLarge,
                commissionBatchSize: this.chunkSizes.commissionUltra,
                strategy: 'mega-scale',
                description: 'Mega-scale chunked (200K+ trades)'
            };
        }
    }

    getRecommendedPoolSize() {
        const recommended = (this.maxConcurrency * 2) + 10;
        return {
            maxPoolSize: Math.min(recommended, 50),
            minPoolSize: Math.max(Math.floor(this.maxConcurrency * 0.5), 5)
        };
    }

    async startAutoSync() {
        console.log('🔄 Starting automated trade sync service...');
        console.log(`📅 Current sync mode: ${this.currentSyncMode}`);

        const poolSize = this.getRecommendedPoolSize();
        console.log(`💡 Recommended MongoDB pool: max=${poolSize.maxPoolSize}, min=${poolSize.minPoolSize}`);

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
        const startTime = Date.now();

        try {
            console.log('🔄 Starting trade sync at:', new Date().toISOString());
            console.log(`📅 Sync mode: ${this.currentSyncMode}`);

            const accounts = await Account.find({})
                .select('mt5Account user groupName')
                .populate('user', 'firstname lastname email')
                .lean();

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
            } else {
                console.log(`📈 Found ${allNewTrades.length} potential new trades`);
            }

            const unprocessedTrades = await IBClosedTrades.find({
                commissionProcessed: false
            }).lean();

            if (unprocessedTrades.length > 0) {
                console.log(`📊 Found ${unprocessedTrades.length} unprocessed trades from previous runs`);
            }

            let storedTrades = [];
            if (allNewTrades.length > 0) {
                storedTrades = await this.processAndStoreTradesBulk(allNewTrades);
            }

            const allTradesToProcess = [...storedTrades, ...unprocessedTrades];

            if (allTradesToProcess.length === 0) {
                console.log('✅ No trades to process');
                return;
            }

            if (storedTrades.length > 0) {
                console.log(`💾 Stored ${storedTrades.length} new trades`);
            }

            await this.calculateCommissions(allTradesToProcess, batchId, accounts);

            if (this.currentSyncMode === 'INITIAL_SETUP' && storedTrades.length < 100) {
                console.log('💡 Consider switching to regular sync mode with: tradeSyncService.switchToRegularSync()');
            }

            this.lastSyncTime = new Date();
            const duration = ((Date.now() - startTime) / 1000).toFixed(2);
            const throughput = (allTradesToProcess.length / duration).toFixed(0);

            console.log('✅ Trade sync completed successfully');
            console.log(`⏱️  Duration: ${duration}s | Throughput: ${throughput} trades/sec`);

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
        return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    }

    async processAndStoreTradesBulk(apiTrades) {
        console.time('⏱️  Process & Store Trades');

        try {
            const positionIds = apiTrades.map(trade => trade.PositionId.toString());

            const existingTrades = await IBClosedTrades.find({
                positionId: { $in: positionIds }
            }).select('positionId').lean();

            const existingPositionIds = new Set(existingTrades.map(t => t.positionId));

            console.log(`📊 Existing trades: ${existingPositionIds.size} / ${apiTrades.length}`);

            const newTrades = apiTrades.filter(
                trade => !existingPositionIds.has(trade.PositionId.toString())
            );

            if (newTrades.length === 0) {
                console.log('✅ No new trades to store (all already exist)');
                console.timeEnd('⏱️  Process & Store Trades');
                return [];
            }

            console.log(`💾 Preparing ${newTrades.length} new trades for BULK INSERT`);

            const tradeDocuments = newTrades.map(apiTrade => ({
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
            }));

            const storedTrades = await IBClosedTrades.insertMany(tradeDocuments, { ordered: false });

            console.log(`✅ Successfully stored ${storedTrades.length} trades via BULK INSERT`);
            console.timeEnd('⏱️  Process & Store Trades');

            return storedTrades;

        } catch (error) {
            if (error.code === 11000 && error.insertedDocs) {
                console.log(`⚠️  Partial insert: ${error.insertedDocs.length} trades stored (duplicates skipped)`);
                console.timeEnd('⏱️  Process & Store Trades');
                return error.insertedDocs;
            }
            console.error('❌ Error in bulk trade processing:', error.message);
            console.timeEnd('⏱️  Process & Store Trades');
            return [];
        }
    }

    parseAPIDate(dateString) {
        const [datePart, timePart] = dateString.split(' ');
        const [year, month, day] = datePart.split('.');
        return new Date(`${year}-${month}-${day} ${timePart}`);
    }

    async calculateCommissions(trades, batchId, accounts) {
        const tradeCount = trades.length;
        const config = this.getAdaptiveConfig(tradeCount);

        console.log(`💰 Calculating commissions for ${tradeCount} trades...`);
        if (!config.useDetailedLogs) {
            console.log(`⚙️  Strategy: ${config.description}`);
        }
        console.time('⏱️  Commission Calculation');

        const accountMap = new Map();
        accounts.forEach(acc => accountMap.set(acc.mt5Account, acc));

        console.log('📥 Pre-loading reference data...');
        const [groups, adminConfigs, ibConfigs] = await Promise.all([
            Group.find({}).lean(),
            IBAdminConfiguration.find({}).lean(),
            IBClientConfiguration.find({}).populate('userId', 'firstname lastname email').lean()
        ]);

        const groupMap = new Map(groups.map(g => [g.value, g]));
        const adminConfigMap = new Map();
        adminConfigs.forEach(ac => {
            const key = `${ac.groupId}_${ac.level}`;
            adminConfigMap.set(key, ac);
        });

        // ✅ FIXED: Create map using _id instead of userId._id
        const ibConfigMap = new Map();
        ibConfigs.forEach(config => {
            ibConfigMap.set(config._id.toString(), config);
        });

        console.log(`📊 Loaded: ${groups.length} groups, ${adminConfigs.length} admin configs, ${ibConfigs.length} IB configs`);

        const balanceUpdates = new Map();
        const allProcessedTradeIds = [];
        let totalCommissionsCreated = 0;

        if (!config.useChunking) {
            // ===== SIMPLE MODE =====
            const limit = pLimit(config.concurrency);

            const promises = trades.map(trade =>
                limit(async () => {
                    try {
                        if (config.useDetailedLogs) {
                            console.log(`🔄 Processing trade ${trade._id} for MT5 account: ${trade.mt5Account}`);
                        }

                        const account = accountMap.get(trade.mt5Account);
                        if (!account || !account.user) {
                            if (config.useDetailedLogs) {
                                console.log(`⚠️ No account/user found for MT5 account: ${trade.mt5Account}`);
                            }
                            return null;
                        }

                        if (config.useDetailedLogs) {
                            console.log(`👤 Found account for user: ${account.user.email}, group: ${account.groupName}`);
                        }

                        // ✅ FIXED: Find by userId instead of _id
                        let clientIBConfig = null;
                        for (const [id, config] of ibConfigMap) {
                            if (config.userId._id.toString() === account.user._id.toString()) {
                                clientIBConfig = config;
                                break;
                            }
                        }

                        if (!clientIBConfig) {
                            if (config.useDetailedLogs) {
                                console.log(`⚠️ No IB configuration found for user: ${account.user.email}`);
                            }
                            return null;
                        }

                        if (config.useDetailedLogs) {
                            console.log(`🔗 Found IB config for user: ${account.user.email}, level: ${clientIBConfig.level}, parent: ${clientIBConfig.parent ? 'Yes' : 'No'}`);
                            console.log(`🔍 Building hierarchy chain starting from user ID: ${clientIBConfig.userId._id}`);
                        }

                        const hierarchy = this.getHierarchyChainOptimized(clientIBConfig, ibConfigMap, config.useDetailedLogs);

                        if (hierarchy.length === 0) {
                            if (config.useDetailedLogs) {
                                console.log(`⚠️ No hierarchy found for user: ${account.user.email} (this user is likely at the top level with no parents)`);
                            }
                            return null;
                        }

                        if (config.useDetailedLogs) {
                            console.log(`🔗 Processing hierarchy chain of ${hierarchy.length} levels for user: ${account.user.email}`);
                        }

                        const group = groupMap.get(account.groupName);
                        if (!group) {
                            if (config.useDetailedLogs) {
                                console.log(`⚠️ No group found for groupName: ${account.groupName}`);
                            }
                            return null;
                        }

                        if (config.useDetailedLogs) {
                            console.log(`✅ Found group: ${group.name} (${group.value})`);
                        }

                        const createdCommissions = [];

                        for (let i = 0; i < hierarchy.length; i++) {
                            const ibConfig = hierarchy[i];
                            const level = i + 1;

                            if (config.useDetailedLogs) {
                                console.log(`💰 Creating commission for level ${level}, IB: ${ibConfig.userId.email}`);
                            }

                            const adminConfigKey = `${group._id}_${level}`;
                            const adminConfig = adminConfigMap.get(adminConfigKey);

                            if (!adminConfig) {
                                if (config.useDetailedLogs) {
                                    console.log(`⚠️ No admin configuration found for group: ${group.name}, level: ${level}`);
                                }
                                continue;
                            }

                            if (config.useDetailedLogs) {
                                console.log(`✅ Found admin config: Level ${adminConfig.level}, Bonus: $${adminConfig.bonusPerLot}/lot`);
                            }

                            const commissionAmount = adminConfig.bonusPerLot * trade.volume;

                            if (config.useDetailedLogs) {
                                console.log(`💵 Calculating commission: $${adminConfig.bonusPerLot} × ${trade.volume} lots = $${commissionAmount}`);
                            }

                            createdCommissions.push({
                                tradeId: trade._id,
                                clientId: account.user._id,
                                clientMT5Account: trade.mt5Account,
                                ibUserId: ibConfig.userId._id,
                                ibConfigurationId: ibConfig._id,
                                level,
                                bonusPerLot: adminConfig.bonusPerLot,
                                volume: trade.volume,
                                commissionAmount,
                                symbol: trade.symbol,
                                profit: trade.profit,
                                openTime: trade.openTime,
                                closeTime: trade.closeTime,
                                openPrice: trade.openPrice,
                                closePrice: trade.closePrice,
                                baseAmount: Math.abs(trade.profit),
                                groupName: account.groupName,
                                status: 'pending',
                                batchId
                            });

                            const id = ibConfig._id.toString();
                            balanceUpdates.set(id, (balanceUpdates.get(id) || 0) + commissionAmount);

                            if (config.useDetailedLogs) {
                                console.log(`💰 ✅ Created commission: $${commissionAmount.toFixed(4)} for ${ibConfig.userId.email} (Level ${level})`);
                            }
                        }

                        if (config.useBulkCommissions) {
                            return { tradeId: trade._id, commissions: createdCommissions };
                        } else {
                            for (const comm of createdCommissions) {
                                try {
                                    await IBCommission.create(comm);
                                    totalCommissionsCreated++;
                                } catch (error) {
                                    if (error.code === 11000) {
                                        if (config.useDetailedLogs) {
                                            console.log(`ℹ️ Commission already exists (duplicate prevented)`);
                                        }
                                    } else {
                                        console.error(`❌ Error creating commission:`, error.message);
                                    }
                                }
                            }
                            return { tradeId: trade._id, commissions: [] };
                        }
                    } catch (error) {
                        console.error(`❌ Error processing trade ${trade._id}:`, error.message);
                        return null;
                    }
                })
            );

            const results = (await Promise.all(promises)).filter(r => r !== null);

            if (config.useBulkCommissions) {
                const allCommissions = [];
                results.forEach(r => {
                    if (r.tradeId) allProcessedTradeIds.push(r.tradeId);
                    if (r.commissions) allCommissions.push(...r.commissions);
                });

                if (allCommissions.length > 0) {
                    totalCommissionsCreated = await this.bulkInsertCommissionsInBatches(
                        allCommissions,
                        config.commissionBatchSize
                    );
                }
            } else {
                results.forEach(r => {
                    if (r.tradeId) allProcessedTradeIds.push(r.tradeId);
                });
            }

        } else {
            // ===== CHUNKED MODE =====
            const totalChunks = Math.ceil(tradeCount / config.tradeChunkSize);

            for (let chunkIndex = 0; chunkIndex < tradeCount; chunkIndex += config.tradeChunkSize) {
                const tradeChunk = trades.slice(
                    chunkIndex,
                    Math.min(chunkIndex + config.tradeChunkSize, tradeCount)
                );
                const currentChunk = Math.floor(chunkIndex / config.tradeChunkSize) + 1;

                console.log(`🔄 Processing chunk ${currentChunk}/${totalChunks} (${tradeChunk.length} trades)`);

                const limit = pLimit(config.concurrency);
                const chunkCommissions = [];

                const promises = tradeChunk.map(trade =>
                    limit(async () => {
                        try {
                            const account = accountMap.get(trade.mt5Account);
                            if (!account || !account.user) return null;

                            // ✅ FIXED: Find by userId
                            let clientIBConfig = null;
                            for (const [id, config] of ibConfigMap) {
                                if (config.userId._id.toString() === account.user._id.toString()) {
                                    clientIBConfig = config;
                                    break;
                                }
                            }

                            if (!clientIBConfig) return null;

                            const hierarchy = this.getHierarchyChainOptimized(clientIBConfig, ibConfigMap, false);
                            if (hierarchy.length === 0) return null;

                            const group = groupMap.get(account.groupName);
                            if (!group) return null;

                            for (let i = 0; i < hierarchy.length; i++) {
                                const ibConfig = hierarchy[i];
                                const level = i + 1;

                                const adminConfigKey = `${group._id}_${level}`;
                                const adminConfig = adminConfigMap.get(adminConfigKey);
                                if (!adminConfig) continue;

                                const commissionAmount = adminConfig.bonusPerLot * trade.volume;

                                chunkCommissions.push({
                                    tradeId: trade._id,
                                    clientId: account.user._id,
                                    clientMT5Account: trade.mt5Account,
                                    ibUserId: ibConfig.userId._id,
                                    ibConfigurationId: ibConfig._id,
                                    level,
                                    bonusPerLot: adminConfig.bonusPerLot,
                                    volume: trade.volume,
                                    commissionAmount,
                                    symbol: trade.symbol,
                                    profit: trade.profit,
                                    openTime: trade.openTime,
                                    closeTime: trade.closeTime,
                                    openPrice: trade.openPrice,
                                    closePrice: trade.closePrice,
                                    baseAmount: Math.abs(trade.profit),
                                    groupName: account.groupName,
                                    status: 'pending',
                                    batchId
                                });

                                const id = ibConfig._id.toString();
                                balanceUpdates.set(id, (balanceUpdates.get(id) || 0) + commissionAmount);
                            }

                            return trade._id;
                        } catch (error) {
                            console.error(`❌ Error processing trade ${trade._id}:`, error.message);
                            return null;
                        }
                    })
                );

                const chunkTradeIds = (await Promise.all(promises)).filter(id => id !== null);
                allProcessedTradeIds.push(...chunkTradeIds);

                console.log(`✅ Chunk prepared: ${chunkCommissions.length} commissions`);

                if (chunkCommissions.length > 0) {
                    const inserted = await this.bulkInsertCommissionsInBatches(
                        chunkCommissions,
                        config.commissionBatchSize
                    );
                    totalCommissionsCreated += inserted;
                }

                chunkCommissions.length = 0;

                if (currentChunk % 5 === 0 || currentChunk === totalChunks) {
                    const progress = ((allProcessedTradeIds.length / tradeCount) * 100).toFixed(1);
                    console.log(`📈 Progress: ${allProcessedTradeIds.length}/${tradeCount} (${progress}%)`);
                }
            }
        }

        console.log(`✅ Total: ${totalCommissionsCreated} commissions created from ${allProcessedTradeIds.length} trades`);

        if (allProcessedTradeIds.length > 0) {
            if (allProcessedTradeIds.length <= 100) {
                await IBClosedTrades.updateMany(
                    { _id: { $in: allProcessedTradeIds } },
                    { commissionProcessed: true, processedAt: new Date() }
                );
            } else {
                const UPDATE_CHUNK_SIZE = 10000;
                for (let i = 0; i < allProcessedTradeIds.length; i += UPDATE_CHUNK_SIZE) {
                    const idsChunk = allProcessedTradeIds.slice(i, Math.min(i + UPDATE_CHUNK_SIZE, allProcessedTradeIds.length));
                    await IBClosedTrades.updateMany(
                        { _id: { $in: idsChunk } },
                        { commissionProcessed: true, processedAt: new Date() }
                    );
                }
            }
            console.log(`✅ Updated ${allProcessedTradeIds.length} trade statuses`);
        }

        await this.updateIBBalances(balanceUpdates, config.useDetailedLogs);
        await this.confirmCommissions(batchId);

        console.timeEnd('⏱️  Commission Calculation');
    }

    // ✅ FIXED: Hierarchy lookup by _id
    getHierarchyChainOptimized(clientIBConfig, ibConfigMap, useDetailedLogs) {
        const hierarchy = [];
        let currentConfig = clientIBConfig;

        while (currentConfig && currentConfig.parent) {
            const parentId = currentConfig.parent.toString();
            const parentConfig = ibConfigMap.get(parentId);

            if (parentConfig) {
                if (useDetailedLogs) {
                    console.log(`📈 Found parent: ${parentConfig.userId.email}, level: ${parentConfig.level}`);
                }
                hierarchy.push(parentConfig);
                currentConfig = parentConfig;
            } else {
                if (useDetailedLogs) {
                    console.log(`⚠️ Parent config not found for ID: ${currentConfig.parent}`);
                }
                break;
            }
        }

        if (useDetailedLogs) {
            console.log(`📊 Final hierarchy chain length: ${hierarchy.length}`);
        }

        return hierarchy;
    }

    async bulkInsertCommissionsInBatches(commissions, batchSize) {
        let totalInserted = 0;
        const totalBatches = Math.ceil(commissions.length / batchSize);

        for (let i = 0; i < commissions.length; i += batchSize) {
            const batch = commissions.slice(i, Math.min(i + batchSize, commissions.length));
            const currentBatch = Math.floor(i / batchSize) + 1;

            try {
                const result = await IBCommission.insertMany(batch, { ordered: false });
                totalInserted += result.length;

                if (totalBatches > 1) {
                    console.log(`💾 Commission batch ${currentBatch}/${totalBatches}: ${result.length} inserted`);
                }
            } catch (error) {
                if (error.code === 11000 && error.insertedDocs) {
                    totalInserted += error.insertedDocs.length;
                    if (totalBatches > 1) {
                        console.log(`⚠️  Commission batch ${currentBatch}/${totalBatches}: ${error.insertedDocs.length} inserted (duplicates skipped)`);
                    }
                } else {
                    console.error(`❌ Commission batch ${currentBatch} error:`, error.message);
                }
            }
        }

        if (totalBatches === 1) {
            console.log(`✅ Bulk inserted ${totalInserted} commissions`);
        }

        return totalInserted;
    }

    async updateIBBalances(balanceUpdates, useDetailedLogs) {
        if (balanceUpdates.size === 0) return;

        console.log(`💳 Updating IB balances for ${balanceUpdates.size} configurations...`);

        for (const [ibConfigId, amount] of balanceUpdates) {
            try {
                const result = await IBClientConfiguration.findByIdAndUpdate(
                    ibConfigId,
                    { $inc: { IBbalance: amount } },
                    { new: true }
                );

                if (result) {
                    if (useDetailedLogs) {
                        console.log(`💰 Added ${amount.toFixed(4)} to IB config ${ibConfigId} (New balance: ${result.IBbalance.toFixed(4)})`);
                    }
                } else {
                    console.error(`❌ Failed to update balance for IB config ${ibConfigId} - config not found`);
                }
            } catch (error) {
                console.error(`❌ Error updating balance for ${ibConfigId}:`, error);
            }
        }

        console.log(`✅ Updated ${balanceUpdates.size} IB balances`);
    }

    async confirmCommissions(batchId) {
        try {
            const result = await IBCommission.updateMany(
                { batchId, status: 'pending' },
                { status: 'confirmed' }
            );
            console.log(`✅ Confirmed ${result.modifiedCount} commissions for batch ${batchId}`);
        } catch (error) {
            console.error(`❌ Error confirming commissions for batch ${batchId}:`, error);
        }
    }

    getSyncStatus() {
        const poolSize = this.getRecommendedPoolSize();
        const memoryGB = (this.totalMemory / (1024 * 1024 * 1024)).toFixed(2);
        const freeGB = (this.freeMemory / (1024 * 1024 * 1024)).toFixed(2);

        return {
            isProcessing: this.isProcessing,
            lastSyncTime: this.lastSyncTime,
            nextSyncIn: this.isProcessing ? 'Processing...' : '30 seconds',
            syncMode: this.currentSyncMode,
            daysRange: this.syncModes[this.currentSyncMode],
            serverSpecs: {
                cpuCores: this.cpuCores,
                totalMemoryGB: memoryGB,
                freeMemoryGB: freeGB,
                maxConcurrency: this.maxConcurrency,
                turboMode: this.turboMode,
                recommendedPoolSize: poolSize
            }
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