/**
 * Quick read-only inspection script to print a user's `analytics` and latest session.
 * Usage:
 *   npm install --no-save firebase-admin
 *   node scripts/inspect-latest-session.mjs Harry
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Missing GOOGLE_APPLICATION_CREDENTIALS env var.');
    process.exit(1);
}

initializeApp({ credential: applicationDefault() });
const db = getFirestore();
const auth = getAuth();

const targetName = (process.argv[2] || 'Harry').toLowerCase();

async function main() {
    const { users } = await auth.listUsers(1000);
    const match = users.find(
        (u) => (u.displayName || '').toLowerCase() === targetName || u.uid === process.argv[2]
    );
    if (!match) {
        console.error(`User "${process.argv[2] || 'Harry'}" not found.`);
        process.exit(1);
    }

    const userRef = db.collection('users').doc(match.uid);
    const [userSnap, latestSessions] = await Promise.all([
        userRef.get(),
        userRef.collection('sessions').orderBy('completedAt', 'desc').limit(1).get(),
    ]);

    console.log('\n=== USER ANALYTICS ===');
    console.log(JSON.stringify(userSnap.data()?.analytics || {}, null, 2));

    console.log('\n=== LATEST SESSION ===');
    if (latestSessions.empty) {
        console.log('(no sessions)');
    } else {
        const docSnap = latestSessions.docs[0];
        console.log('Session ID:', docSnap.id);
        console.log(JSON.stringify(docSnap.data(), null, 2));
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
