/**
 * Import function triggers from their respective submodules:
 *
 * const {onCall} = require("firebase-functions/v2/https");
 * const {onDocumentWritten} = require("firebase-functions/v2/firestore");
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

// const {setGlobalOptions} = require("firebase-functions");
// const {onRequest} = require("firebase-functions/https");
// const logger = require("firebase-functions/logger");

// For cost control, you can set the maximum number of containers that can be
// running at the same time. This helps mitigate the impact of unexpected
// traffic spikes by instead downgrading performance. This limit is a
// per-function limit. You can override the limit for each function using the
// `maxInstances` option in the function's options, e.g.
// `onRequest({ maxInstances: 5 }, (req, res) => { ... })`.
// NOTE: setGlobalOptions does not apply to functions using the v1 API. V1
// functions should each use functions.runWith({ maxInstances: 10 }) instead.
// In the v1 API, each function can only serve one request per container, so
// this will be the maximum concurrent request count.

// setGlobalOptions({ maxInstances: 10 });

// Create and deploy your first functions
// https://firebase.google.com/docs/functions/get-started

// exports.helloWorld = onRequest((request, response) => {
//   logger.info("Hello logs!", {structuredData: true});
//   response.send("Hello from Firebase!");
// });


// yah multiple user ky lyain hai price drop check krny ky lyain

// const functions = require("firebase-functions");
// const admin = require("firebase-admin");
// const axios = require("axios");

// admin.initializeApp();
// const db = admin.firestore();
// const fcm = admin.messaging();

// exports.checkPriceDrops = functions.pubsub
//   .schedule("every 6 hours") // you can change interval
//   .onRun(async (context) => {
//     const usersSnap = await db.collection("user_searches").get();

//     for (const userDoc of usersSnap.docs) {
//       const productsSnap = await userDoc.ref.collection("products").get();

//       for (const doc of productsSnap.docs) {
//         const data = doc.data();
//         const query = data.query;
//         const products = data.products || [];

//         // check each product price online again
//         for (let p of products) {
//           try {
//             const response = await axios.get(
//               "https://real-time-product-search.p.rapidapi.com/search-v2",
//               {
//                 params: {
//                   q: p.title,
//                   country: "us",
//                   language: "en",
//                   limit: "1",
//                 },
//                 headers: {
//                   "x-rapidapi-key": "97e3023e1dmsh8984c0200bf425fp15e25fjsna688dac1d155",
//                   "x-rapidapi-host": "real-time-product-search.p.rapidapi.com",
//                 },
//               }
//             );

//             const newPrice =
//               response.data?.data?.products?.[0]?.offer?.price ?? null;
//             const oldPrice = p.price;

//             if (newPrice && oldPrice && newPrice < oldPrice) {
//               console.log(`📉 Price Drop: ${p.title} ${oldPrice} → ${newPrice}`);
//               await sendPriceDropNotification(userDoc.id, p.title, oldPrice, newPrice);

//               // update Firestore with new price
//               p.price = newPrice;
//               await doc.ref.update({ products });
//             }
//           } catch (err) {
//             console.error("Error checking price:", err.message);
//           }
//         }
//       }
//     }
//     return null;
//   });

// async function sendPriceDropNotification(userId, productName, oldPrice, newPrice) {
//   try {
//     const tokenSnap = await db.collection("users").doc(userId).get();
//     const token = tokenSnap.data()?.fcmToken;
//     if (!token) return;

//     const message = {
//       token,
//       notification: {
//         title: "💸 Price Drop Alert!",
//         body: `${productName} dropped from $${oldPrice} → $${newPrice}`,
//       },
//     };

//     await fcm.send(message);
//     console.log("✅ Notification sent to", userId);
//   } catch (e) {
//     console.error("Notification error:", e);
//   }
// }



// yah single srf test krny ky lyain hai
const functions = require("firebase-functions");
const admin = require("firebase-admin");
const axios = require("axios");

admin.initializeApp();
const db = admin.firestore();
const fcm = admin.messaging();

exports.checkPriceDrops = functions
  .pubsub
  .schedule("every 6 hours")
  .onRun(async (context) => {
    try {
      const usersSnap = await db.collection("user_searches").get();
      if (usersSnap.empty) {
        console.log("No users found in user_searches");
        return null;
      }

      for (const userDoc of usersSnap.docs) {
        const productsSnap = await userDoc.ref.collection("products").get();
        if (productsSnap.empty) {
          console.log(`No products found for user ${userDoc.id}`);
          continue;
        }

        for (const doc of productsSnap.docs) {
          const data = doc.data();
          const product = {
            title: data.productName,
            price: data.price,
            store: data.store,
            link: data.link,
            img: data.img,
            query: data.query,
          };

          try {
            const response = await axios.get(
              "https://real-time-product-search.p.rapidapi.com/search-v2",
              {
                params: {
                  q: product.title,
                  country: "us",
                  language: "en",
                  limit: "1",
                },
                headers: {
                  "x-rapidapi-key": functions.config().rapidapi.key || "97e3023e1dmsh8984c0200bf425fp15e25fjsna688dac1d155",
                  "x-rapidapi-host": "real-time-product-search.p.rapidapi.com",
                },
                timeout: 30000, // 30 seconds timeout for API call
              }
            );

            const newPrice = response.data?.data?.products?.[0]?.offer?.price ?? null;
            const oldPrice = product.price;

            if (newPrice && oldPrice && newPrice < oldPrice) {
              console.log(`📉 Price Drop: ${product.title} ${oldPrice} → ${newPrice}`);
              await sendPriceDropNotification(userDoc.id, product.title, oldPrice, newPrice);
              await doc.ref.update({ price: newPrice });
            } else {
              console.log(`No price drop for ${product.title}: old=${oldPrice}, new=${newPrice}`);
            }
          } catch (err) {
            console.error(`Error checking price for ${product.title}:`, err.message);
          }
        }
      }
      return null;
    } catch (err) {
      console.error("Error in checkPriceDrops:", err);
      return null;
    }
  });

async function sendPriceDropNotification(userId, productName, oldPrice, newPrice) {
  try {
    const tokenSnap = await db.collection("users").doc(userId).get();
    const token = tokenSnap.data()?.fcmToken;
    if (!token) {
      console.log(`No FCM token for user ${userId}`);
      return;
    }

    const message = {
      token,
      notification: {
        title: "💸 Price Drop Alert!",
        body: `${productName} dropped from $${oldPrice} → $${newPrice}`,
      },
    };

    await fcm.send(message);
    console.log("✅ Notification sent to", userId);
  } catch (e) {
    console.error("Notification error for user", userId, ":", e.message);
  }
}