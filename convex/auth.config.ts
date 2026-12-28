// Clerk issues the JWT; Convex validates it against the Clerk issuer.
// Set CLERK_JWT_ISSUER_DOMAIN on the Convex deployment, and create a Clerk
// JWT template named "convex" (Clerk dashboard -> JWT Templates).
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
