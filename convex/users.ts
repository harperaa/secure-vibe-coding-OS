import { internalMutation, mutation, query, QueryCtx, MutationCtx } from "./_generated/server";
import { UserJSON } from "@clerk/backend";
import { v, Validator } from "convex/values";

export const current = query({
  args: {},
  handler: async (ctx) => {
    return await getCurrentUser(ctx);
  },
});

export const upsertFromClerk = internalMutation({
  args: { data: v.any() as Validator<UserJSON> }, // no runtime validation, trust Clerk
  async handler(ctx, { data }) {
    // Extract primary email from Clerk's email_addresses array
    let primaryEmail: string | undefined;
    let emailVerified = false;
    if (data.email_addresses && data.primary_email_address_id) {
      const primary = data.email_addresses.find(
        (e: { id: string }) => e.id === data.primary_email_address_id
      );
      primaryEmail = primary?.email_address;
      emailVerified = primary?.verification?.status === "verified";
    }

    const userAttributes = {
      // Clerk sends null for a name the user has not set
      name:
        [data.first_name, data.last_name].filter(Boolean).join(" ") ||
        primaryEmail ||
        "Unknown User",
      externalId: data.id,
      email: primaryEmail,
      emailVerified,
      clerkUpdatedAt: data.updated_at,
    };

    const user = await userByExternalId(ctx, data.id);
    if (user === null) {
      await ctx.db.insert("users", userAttributes);
    } else if (
      user.clerkUpdatedAt !== undefined &&
      data.updated_at < user.clerkUpdatedAt
    ) {
      // Webhook deliveries can arrive out of order; ignore a stale snapshot.
      return;
    } else {
      await ctx.db.patch(user._id, userAttributes);
    }
  },
});

export const deleteFromClerk = internalMutation({
  args: { clerkUserId: v.string() },
  async handler(ctx, { clerkUserId }) {
    const user = await userByExternalId(ctx, clerkUserId);

    if (user !== null) {
      await ctx.db.delete(user._id);
    } else {
      console.warn(
        `Can't delete user, there is none for Clerk user ID: ${clerkUserId}`,
      );
    }
  },
});



export async function getCurrentUserOrThrow(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    throw new Error("User is not authenticated. Please sign in.");
  }

  const userRecord = await userByExternalId(ctx, identity.subject);
  if (!userRecord) {
    throw new Error(
      `User not found in database. Clerk ID: ${identity.subject}. The user may need to be synced from Clerk.`
    );
  }

  return userRecord;
}

export async function getCurrentUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    return null;
  }
  return await userByExternalId(ctx, identity.subject);
}

async function userByExternalId(ctx: QueryCtx, externalId: string) {
  return await ctx.db
    .query("users")
    .withIndex("byExternalId", (q) => q.eq("externalId", externalId))
    .unique();
}

export async function userByEmail(ctx: QueryCtx, email: string) {
  return await ctx.db
    .query("users")
    .withIndex("byEmail", (q) => q.eq("email", email))
    .unique();
}

/**
 * True when the stored user row is the admin: its email matches ADMIN_EMAIL
 * (case-insensitive) and Clerk has not reported that email as unverified.
 *
 * emailVerified === false (unverified, or no primary email) never grants admin.
 * emailVerified === undefined only occurs on rows written before the field
 * existed; those keep the old email-only rule so the real admin is not locked
 * out, and pick up the strict rule on the user's next Clerk user.updated event.
 */
function isAdminUser(
  user: { email?: string; emailVerified?: boolean } | null,
  adminEmail: string,
): boolean {
  if (!user?.email) return false;
  if (user.email.toLowerCase() !== adminEmail.toLowerCase()) return false;
  if (user.emailVerified === false) return false;
  if (user.emailVerified === undefined) {
    console.warn(
      "Admin row has no emailVerified flag yet (written before verification tracking); " +
        "update the admin's Clerk profile to refresh it via the user.updated webhook.",
    );
  }
  return true;
}

/**
 * Check if the current user is an admin.
 * Admin is determined by matching a Clerk-verified email against the
 * ADMIN_EMAIL environment variable (see isAdminUser).
 * Throws an error if ADMIN_EMAIL is not configured.
 */
export async function isCurrentUserAdmin(ctx: QueryCtx): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) {
    throw new Error("ADMIN_EMAIL environment variable is not configured in Convex dashboard");
  }

  const user = await getCurrentUser(ctx);
  return isAdminUser(user, adminEmail);
}

/**
 * Query to check if the current user is an admin.
 * Used by the frontend to conditionally render admin UI.
 */
export const checkIsAdmin = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    return await isCurrentUserAdmin(ctx);
  },
});

/**
 * Check if the current user is an admin (for mutations).
 * Uses the same logic as isCurrentUserAdmin but works with MutationCtx.
 */
export async function isCurrentUserAdminMutation(ctx: MutationCtx): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) {
    throw new Error("ADMIN_EMAIL environment variable is not configured in Convex dashboard");
  }

  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return false;

  const user = await ctx.db
    .query("users")
    .withIndex("byExternalId", (q) => q.eq("externalId", identity.subject))
    .unique();

  return isAdminUser(user, adminEmail);
}

/**
 * Get current user for mutations, with auto-creation fallback
 * Use this in mutations where you want to auto-create the user if they don't exist
 */
export async function getCurrentUserOrThrowForMutation(ctx: MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    throw new Error("User is not authenticated. Please sign in.");
  }

  let userRecord = await ctx.db
    .query("users")
    .withIndex("byExternalId", (q) => q.eq("externalId", identity.subject))
    .unique();

  // Auto-create user if they don't exist (fallback for webhook issues)
  if (!userRecord) {
    console.log(`Auto-creating user record for Clerk ID: ${identity.subject}`);
    const userId = await ctx.db.insert("users", {
      name: identity.name ?? identity.email ?? "Unknown User",
      externalId: identity.subject,
      email: identity.email,
      // Only an explicit email_verified: true claim counts; this repo's JWT
      // template sends no such claim, so auto-created rows are not admin until
      // the Clerk webhook writes the verified status.
      emailVerified: identity.emailVerified === true,
    });
    userRecord = await ctx.db.get(userId);
    if (!userRecord) {
      throw new Error("Failed to create user record");
    }
  }

  return userRecord;
}