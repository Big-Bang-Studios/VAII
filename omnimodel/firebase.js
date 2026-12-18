import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { doc, getDoc, getFirestore, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { firebaseConfig } from "../firebaseConfig.js";

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

window.omniFirebase = {
  auth,
  onAuthStateChanged,
  async loadUserConfig(uid) {
    const snapshot = await getDoc(doc(db, "omnimodel_users", uid));
    return snapshot.exists() ? snapshot.data() : null;
  },
  async saveUserConfig(uid, config) {
    const { provider, model, rules, profile, schedules, files, longterm_memory } = config;
    const document = { provider, model, rules, profile, schedules, files, longterm_memory };
    if (new TextEncoder().encode(JSON.stringify(document)).byteLength > 900_000) {
      throw new Error("VAII Build account data exceeds the Firestore document size limit.");
    }
    await setDoc(doc(db, "omnimodel_users", uid), { ...document, updatedAt: serverTimestamp() });
  }
};

window.omniFirebaseReady = new Promise((resolve, reject) => {
  let unsubscribe;
  unsubscribe = onAuthStateChanged(auth, user => {
    unsubscribe();
    resolve({ auth, user });
  }, reject);
});
