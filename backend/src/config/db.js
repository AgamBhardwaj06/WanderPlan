const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const mongoUri =
      process.env.MONGO_URI ||
      (process.env.NODE_ENV !== 'production' ? 'mongodb://127.0.0.1:27017/trip_planner' : '');

    if (!mongoUri) {
      console.error('[MongoDB] MONGO_URI environment variable is required in production');
      process.exit(1);
    }

    const conn = await mongoose.connect(mongoUri);
    console.log(`[MongoDB] Connected to database: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.error(`[MongoDB] Connection error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
