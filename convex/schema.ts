import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { paymentAttemptSchemaValidator } from "./paymentAttemptTypes";
import { securityTables } from "secure-vibe-runtime/convex";

export default defineSchema({
    users: defineTable({
      name: v.string(),
      // this the Clerk ID, stored in the subject JWT field
      externalId: v.string(),
      // Primary email from Clerk
      email: v.optional(v.string()),
      // Whether Clerk has verified that primary email. Optional so rows written
      // before this field existed stay valid; see isAdminUser in users.ts.
      emailVerified: v.optional(v.boolean()),
      // Clerk's updated_at of the last webhook snapshot applied, so an older
      // snapshot delivered late cannot overwrite newer state.
      clerkUpdatedAt: v.optional(v.number()),
    })
      .index("byExternalId", ["externalId"])
      .index("byEmail", ["email"]),

    paymentAttempts: defineTable(paymentAttemptSchemaValidator)
      .index("byPaymentId", ["payment_id"])
      .index("byUserId", ["userId"])
      .index("byPayerUserId", ["payer.user_id"]),

    // Security log tables (securityEvents, securityEventCounts,
    // securityCountsRebuild): owned by the secure-vibe-runtime package so index
    // and field changes ship as a package update. See docs/security/AUDIT_LOGGING.md.
    ...securityTables,
  });