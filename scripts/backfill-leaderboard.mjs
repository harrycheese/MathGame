/**
 * One-time admin backfill script to populate `leaderboard/{userId}` from existing
 * Firebase Auth profiles and `users/{userId}/sessions` documents.
 *
 * Usage:
 *   1. Download a Firebase service account key JSON from:
 *      Firebase Console -> Project Settings -> Service Accounts -> Generate new private key
 *   2. Run:
 *      $env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\serviceAccountKey.json"
 *      npx --yes --package=firebase-admin node scripts/backfill-leaderboard.mjs
 *
 * Note: Remember to also deploy the updated Firestore rules so the app can read/write `leaderboard`:
 *      npx firebase-tools deploy --only firestore:rules
 */

import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error(
        'Missing GOOGLE_APPLICATION_CREDENTIALS environment variable pointing to your Firebase service account JSON.'
    );
    process.exit(1);
}

initializeApp({
    credential: applicationDefault(),
});

const db = getFirestore();
const auth = getAuth();

async function getAllUsers() {
    const users = [];
    let nextPageToken;
    do {
        const result = await auth.listUsers(1000, nextPageToken);
        users.push(...result.users);
        nextPageToken = result.pageToken;
    } while (nextPageToken);
    return users;
}

async function main() {
    const users = await getAllUsers();
    console.log(`Found ${users.length} Firebase Auth users.`);

    let written = 0;
    let skipped = 0;

    for (const user of users) {
        if (!user.email && user.providerData.length === 0) {
            skipped++;
            continue; // skip anonymous guests
        }

        const userRef = db.collection('users').doc(user.uid);
        const [userSnap, sessionsSnap] = await Promise.all([
            userRef.get(),
            userRef.collection('sessions').get(),
        ]);

        let bestScore = 0;
        let survivalSessionsCount = 0;
        sessionsSnap.forEach((docSnap) => {
            const data = docSnap.data();
            if (data?.mode !== 'survival') return;
            survivalSessionsCount++;
            const score = Number(data?.score || 0);
            if (score > bestScore) bestScore = score;
        });

        const lbRef = db.collection('leaderboard').doc(user.uid);
        if (bestScore <= 0 || survivalSessionsCount === 0) {
            // Remove any stale non-survival entry if user has no Time Challenge scores
            await lbRef.delete().catch(() => {});
            skipped++;
            continue;
        }

        const userData = userSnap.exists ? userSnap.data() : {};
        const analytics = userData?.analytics || {};
        const displayName = (user.displayName || 'Player').slice(0, 50);

        await lbRef.set(
            {
                userId: user.uid,
                displayName,
                bestScore,
                sessionsPlayed: survivalSessionsCount,
                totalEquationsSolved: Number(analytics.totalEquationsSolved ?? 0),
                updatedAt: Date.now(),
            },
            { merge: true }
        );

        written++;
        console.log(`Synced ${displayName} (${user.uid}): bestScore=${bestScore} (${survivalSessionsCount} Time Challenge games)`);
    }

    console.log(`Done! Synced ${written} leaderboard entries (skipped ${skipped}).`);
}

main().catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
});
