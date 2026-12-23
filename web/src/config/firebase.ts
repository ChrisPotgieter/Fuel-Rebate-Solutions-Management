// Import the functions you need from the SDKs you need
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';

// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: 'AIzaSyBKWTFc8A1pYuyM9PNvJrzrYQ7Y3esDo0Q',
  authDomain: 'ftsm-web-platform.firebaseapp.com',
  projectId: 'ftsm-web-platform',
  storageBucket: 'ftsm-web-platform.firebasestorage.app',
  messagingSenderId: '864589195467',
  appId: '1:864589195467:web:39dbe419610b181010134e',
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, 'europe-west1');
