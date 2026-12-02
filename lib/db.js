/**
 * MongoDB Persistence Layer for ML Model Training & Runs
 * Zero logging statements
 */

const { MongoClient } = require('mongodb');

let cachedClient = null;
let cachedDb = null;

const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URL;
const DB_NAME = process.env.MONGODB_DB || 'optionsbot_db';

async function connectToDatabase() {
  if (!MONGODB_URI) {
    return { client: null, db: null, error: 'MONGODB_URI environment variable is not defined' };
  }

  if (cachedClient && cachedDb) {
    return { client: cachedClient, db: cachedDb, error: null };
  }

  try {
    const client = new MongoClient(MONGODB_URI, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
    });
    await client.connect();
    const db = client.db(DB_NAME);
    cachedClient = client;
    cachedDb = db;
    return { client, db, error: null };
  } catch (err) {
    return { client: null, db: null, error: err.message || 'Failed to connect to MongoDB' };
  }
}

async function getDbStatus() {
  const isConfigured = Boolean(MONGODB_URI);
  if (!isConfigured) {
    return {
      configured: false,
      connected: false,
      database: DB_NAME,
      message: 'MONGODB_URI is not set in Vercel environment variables'
    };
  }

  const { db, error } = await connectToDatabase();
  return {
    configured: true,
    connected: Boolean(db && !error),
    database: DB_NAME,
    message: error ? `Connection failed: ${error}` : 'Connected to MongoDB Atlas'
  };
}

async function saveTrainingRun(runData) {
  const { db, error } = await connectToDatabase();
  if (!db || error) {
    return {
      success: false,
      storage: 'memory_fallback',
      message: error || 'Database not connected'
    };
  }

  try {
    const collection = db.collection('ml_training_runs');
    const doc = {
      ...runData,
      createdAt: new Date(),
    };
    const result = await collection.insertOne(doc);
    return {
      success: true,
      storage: 'mongodb',
      id: result.insertedId,
      message: 'Saved model training run to MongoDB'
    };
  } catch (err) {
    return {
      success: false,
      storage: 'error',
      message: err.message || 'Failed to insert document'
    };
  }
}

async function listTrainingRuns(limit = 10) {
  const { db, error } = await connectToDatabase();
  if (!db || error) {
    return { success: false, runs: [], error: error || 'Database not connected' };
  }

  try {
    const collection = db.collection('ml_training_runs');
    const runs = await collection
      .find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    return { success: true, runs };
  } catch (err) {
    return { success: false, runs: [], error: err.message || 'Failed to query runs' };
  }
}

module.exports = {
  getDbStatus,
  saveTrainingRun,
  listTrainingRuns
};
