const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'db.json');
const SERVICE_ACCOUNT_FILE = path.join(__dirname, 'firebase-service-account.json');

let dbType = 'local'; // 'local' or 'firebase'
let firestore = null;

// Check if Firebase Service Account exists to initialize Firestore
if (fs.existsSync(SERVICE_ACCOUNT_FILE)) {
  try {
    const admin = require('firebase-admin');
    const serviceAccount = require(SERVICE_ACCOUNT_FILE);
    
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    
    firestore = admin.firestore();
    dbType = 'firebase';
    console.log('🌟 [FIREBASE] Successfully connected to Firebase Firestore!');
  } catch (error) {
    console.error('❌ [FIREBASE] Failed to initialize Firebase Admin SDK. Falling back to db.json:', error.message);
  }
} else {
  console.log('ℹ️ [DATABASE] Running in local JSON storage mode (db.json). To switch to Firebase Firestore, add firebase-service-account.json in the backend directory.');
}

// ----------------------------------------------------
// LOCAL JSON DB HELPERS
// ----------------------------------------------------
function readLocalDB() {
  try {
    const data = fs.readFileSync(DB_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading local JSON db:', error);
    return { villas: [], bookings: [], users: [], blogs: [] };
  }
}

function writeLocalDB(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing local JSON db:', error);
  }
}

// ----------------------------------------------------
// ABSTRACT DATABASE ACTIONS (Dual local/firestore support)
// ----------------------------------------------------

// 1. VILLAS
async function getVillas() {
  if (dbType === 'firebase') {
    const snapshot = await firestore.collection('villas').get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } else {
    return readLocalDB().villas;
  }
}

async function getVillaById(id) {
  if (dbType === 'firebase') {
    const doc = await firestore.collection('villas').doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
  } else {
    const db = readLocalDB();
    return db.villas.find(v => v.id === id) || null;
  }
}

async function createVilla(villaData) {
  if (dbType === 'firebase') {
    const ref = firestore.collection('villas').doc(villaData.id);
    await ref.set(villaData);
    return villaData;
  } else {
    const db = readLocalDB();
    db.villas.push(villaData);
    writeLocalDB(db);
    return villaData;
  }
}

async function updateVilla(id, villaData) {
  if (dbType === 'firebase') {
    await firestore.collection('villas').doc(id).update(villaData);
    const updatedDoc = await firestore.collection('villas').doc(id).get();
    return { id: updatedDoc.id, ...updatedDoc.data() };
  } else {
    const db = readLocalDB();
    const idx = db.villas.findIndex(v => v.id === id);
    if (idx === -1) return null;
    db.villas[idx] = { ...db.villas[idx], ...villaData, id };
    writeLocalDB(db);
    return db.villas[idx];
  }
}

async function deleteVilla(id) {
  if (dbType === 'firebase') {
    await firestore.collection('villas').doc(id).delete();
    return true;
  } else {
    const db = readLocalDB();
    const len = db.villas.length;
    db.villas = db.villas.filter(v => v.id !== id);
    if (db.villas.length === len) return false;
    writeLocalDB(db);
    return true;
  }
}

// 2. BOOKINGS
async function getBookings() {
  if (dbType === 'firebase') {
    const snapshot = await firestore.collection('bookings').get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } else {
    return readLocalDB().bookings;
  }
}

async function createBooking(bookingData) {
  if (dbType === 'firebase') {
    await firestore.collection('bookings').doc(bookingData.id).set(bookingData);
    return bookingData;
  } else {
    const db = readLocalDB();
    db.bookings.push(bookingData);
    writeLocalDB(db);
    return bookingData;
  }
}

async function updateBookingStatus(id, status) {
  if (dbType === 'firebase') {
    await firestore.collection('bookings').doc(id).update({ status });
    const updated = await firestore.collection('bookings').doc(id).get();
    return { id: updated.id, ...updated.data() };
  } else {
    const db = readLocalDB();
    const booking = db.bookings.find(b => b.id === id);
    if (!booking) return null;
    booking.status = status;
    writeLocalDB(db);
    return booking;
  }
}

// 3. USERS
async function getUsers() {
  if (dbType === 'firebase') {
    const snapshot = await firestore.collection('users').get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } else {
    return readLocalDB().users;
  }
}

async function getUserById(id) {
  if (dbType === 'firebase') {
    const doc = await firestore.collection('users').doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
  } else {
    return readLocalDB().users.find(u => u.id === id) || null;
  }
}

async function updateUser(id, userData) {
  if (dbType === 'firebase') {
    await firestore.collection('users').doc(id).update(userData);
    const doc = await firestore.collection('users').doc(id).get();
    return { id: doc.id, ...doc.data() };
  } else {
    const db = readLocalDB();
    const idx = db.users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    db.users[idx] = { ...db.users[idx], ...userData, id };
    writeLocalDB(db);
    return db.users[idx];
  }
}

// 4. BLOGS
async function getBlogs() {
  if (dbType === 'firebase') {
    const snapshot = await firestore.collection('blogs').get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } else {
    return readLocalDB().blogs;
  }
}

module.exports = {
  dbType,
  getVillas,
  getVillaById,
  createVilla,
  updateVilla,
  deleteVilla,
  getBookings,
  createBooking,
  updateBookingStatus,
  getUsers,
  getUserById,
  updateUser,
  getBlogs
};
