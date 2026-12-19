import { Client } from "appwrite";

export const client = new Client()
  .setEndpoint("https://nyc.cloud.appwrite.io/v1")
  .setProject("6b2675b55457aa92d386");

export async function pingAppwrite() {
  try {
    await client.ping();
    console.info("[Appwrite] Ping successful.");
  } catch (error) {
    console.warn(
      "[Appwrite] Ping failed; local development can continue.",
      error,
    );
  }
}
