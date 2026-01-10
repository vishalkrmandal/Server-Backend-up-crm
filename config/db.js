// backend/config/db.js
const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      maxPoolSize: 100,                    // Increased for 50K users
      minPoolSize: 20,                     // Keep more ready connections
      serverSelectionTimeoutMS: 10000,      // Keep - fail fast
      socketTimeoutMS: 60000,              // Keep - prevent hanging
      // ✅ Write & Read Configuration
      retryWrites: true,                   // Automatic retry on network issues
      retryReads: true,                    // Also retry reads

      // ✅ Performance Optimization
      compressors: ['zlib'],               // Enable compression for large data transfers
      zlibCompressionLevel: 6,             // Compression level (1-9, 6 is balanced)

      // w: 'majority',                    // Remove - useless with single server
      // readPreference: 'primary',        // Remove - only one server
      heartbeatFrequencyMS: 10000,         // Keep - health monitoring
      maxIdleTimeMS: 60000,                // Add - close idle connections
      connectTimeoutMS: 10000,
      autoIndex: false,                    // IMPORTANT: Don't auto-create indexes (slow in prod)
      family: 4,                           // IMPORTANT: Force IPv4 (avoid IPv6 lookup delay)
    });

    // ✅ FIXED: Proper console.log with parentheses
    console.log('✅ MongoDB Connected Successfully');
    console.log(`📊 Database: ${conn.connection.name}`);
    console.log(`🖥️  Host: ${conn.connection.host}:${conn.connection.port}`);
    console.log(`🔗 Pool: max=${conn.connection.maxPoolSize || 50}, min=${conn.connection.minPoolSize || 15}`);
  } catch (error) {
    console.error('MongoDB connection error:', error);
    process.exit(1);
  }
};


// Add after your connection code
mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected');
});

mongoose.connection.on('reconnected', () => {
  console.log('MongoDB reconnected');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB error:', err.message);
});

// // Handle cleanup on process termination
// process.on('SIGINT', async () => {
//   await syncManager.close();
//   await mongoose.connection.close();
//   process.exit(0);
// });

module.exports = connectDB;
