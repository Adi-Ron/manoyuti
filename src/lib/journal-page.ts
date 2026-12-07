import { notFound } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  JournalError,
  ownedJournalPost,
  type JournalActor,
} from "./journal-access";

/** Missing and unauthorized IDs share the same page response; outages remain errors. */
export async function ownedJournalPage(
  db: SupabaseClient,
  actor: JournalActor,
  id: string,
) {
  try {
    return await ownedJournalPost(db, actor, id);
  } catch (error) {
    if (error instanceof JournalError && error.status === 404) notFound();
    throw error;
  }
}
