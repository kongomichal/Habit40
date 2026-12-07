import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyB2_RZ7EciciyRkh9z31L5YhZPDH31Dda0',
  authDomain: 'habits40.firebaseapp.com',
  projectId: 'habits40',
  storageBucket: 'habits40.firebasestorage.app',
  messagingSenderId: '194242929248',
  appId: '1:194242929248:web:7e1f37717fda1d1c64d905'
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

let dbInstance;
try {
  dbInstance = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch (err) {
  dbInstance = getFirestore(app);
}
export const db = dbInstance;

export function translateAuthError(error) {
  const code = error && error.code ? error.code : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Podaj poprawny adres e-mail.';
    case 'auth/user-disabled':
      return 'To konto zostało zablokowane.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Nieprawidłowy adres e-mail lub hasło.';
    case 'auth/email-already-in-use':
      return 'Konto z tym adresem e-mail już istnieje. Zaloguj się.';
    case 'auth/weak-password':
      return 'Hasło powinno mieć co najmniej 6 znaków.';
    case 'auth/too-many-requests':
      return 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.';
    case 'auth/network-request-failed':
      return 'Brak połączenia z internetem. Sprawdź sieć i spróbuj ponownie.';
    default:
      return 'Wystąpił błąd logowania. Spróbuj ponownie.';
  }
}

export {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut
};

// =========================================================================
// Firestore Cloud Persistence
// Structure:
//   users/{uid}/meta/profile        -> { customHabits: string[], updatedAt: string }
//   users/{uid}/entries/{YYYY-MM-DD} -> { text, highlight, mood, habits, updatedAt }
// =========================================================================
export const CloudStore = {
  async loadUserData(uid, defaultHabits) {
    const profileRef = doc(db, 'users', uid, 'meta', 'profile');
    const entriesCol = collection(db, 'users', uid, 'entries');

    const [profileSnap, entriesSnap] = await Promise.all([
      getDoc(profileRef),
      getDocs(entriesCol)
    ]);

    const entries = {};
    entriesSnap.forEach((docSnap) => {
      const val = docSnap.data();
      if (val && typeof val === 'object') {
        entries[docSnap.id] = val;
      }
    });

    let customHabits = [...defaultHabits];
    if (profileSnap.exists()) {
      const profileData = profileSnap.data();
      if (Array.isArray(profileData.customHabits) && profileData.customHabits.length > 0) {
        customHabits = profileData.customHabits;
      }
    }

    return { entries, customHabits };
  },

  async saveEntry(uid, dateKey, entry) {
    const ref = doc(db, 'users', uid, 'entries', dateKey);
    await setDoc(ref, entry);
  },

  async deleteEntry(uid, dateKey) {
    const ref = doc(db, 'users', uid, 'entries', dateKey);
    await deleteDoc(ref);
  },

  async saveCustomHabits(uid, customHabits) {
    const profileRef = doc(db, 'users', uid, 'meta', 'profile');
    await setDoc(
      profileRef,
      { customHabits, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  },

  async saveMany(uid, entriesMap, customHabits) {
    const keys = Object.keys(entriesMap || {});
    const CHUNK_SIZE = 400;

    for (let i = 0; i < keys.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = keys.slice(i, i + CHUNK_SIZE);
      slice.forEach((key) => {
        const ref = doc(db, 'users', uid, 'entries', key);
        batch.set(ref, entriesMap[key]);
      });
      await batch.commit();
    }

    if (Array.isArray(customHabits)) {
      await this.saveCustomHabits(uid, customHabits);
    }
  },

  async clearAllEntries(uid, entryKeys, defaultHabits) {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < entryKeys.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = entryKeys.slice(i, i + CHUNK_SIZE);
      slice.forEach((key) => {
        const ref = doc(db, 'users', uid, 'entries', key);
        batch.delete(ref);
      });
      await batch.commit();
    }
    await this.saveCustomHabits(uid, defaultHabits);
  }
};

