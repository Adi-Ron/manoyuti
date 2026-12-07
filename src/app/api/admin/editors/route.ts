import { readJournalJson } from "@/lib/journal-request";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { EDITOR_COLUMNS } from "@/lib/journal-access";
import { slugify } from "@/lib/journal-content";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { auditAccess, rateLimit } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function GET() {
  const admin = await getAdminUser();
  if (!admin)
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 403 },
    );
  const { data, error } = await createServiceClient()
    .from("blog_editors")
    .select(EDITOR_COLUMNS)
    .order("created_at", { ascending: false });
  return NextResponse.json(
    error
      ? { error: "Run the blog publishing migration to manage editors." }
      : { editors: data },
    { status: error ? 503 : 200, headers: PRIVATE_HEADERS },
  );
}
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const admin = await getAdminUser();
  if (!admin)
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 403 },
    );
  try {
    const b = await readJournalJson(request, 2000);
    const name = typeof b.name === "string" ? b.name.trim() : "",
      email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "",
      password = b.password;
    if (
      !name ||
      name.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    )
      return NextResponse.json(
        {
          error:
            "Enter a name, valid login email and initial password of 12–128 characters.",
        },
        { status: 400 },
      );
    const db = createServiceClient();
    await rateLimit(db, "journal-editor-create", admin.user.id, 15, 3600);
    const setup = await db.from("blog_editors").select("id").limit(0);
    if (setup.error) throw new Error();
    const created = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error || !created.data.user)
      return NextResponse.json(
        {
          error:
            "This login could not be created. Check whether the email is already in use and that the password meets the Auth requirements.",
        },
        { status: 409 },
      );
    const { data, error } = await db
      .from("blog_editors")
      .insert({
        id: created.data.user.id,
        email,
        full_name: name,
        public_slug: `${slugify(name) || "author"}-${randomUUID().slice(0, 8)}`,
      })
      .select(EDITOR_COLUMNS)
      .single();
    if (error) {
      await db.auth.admin.deleteUser(created.data.user.id);
      throw new Error();
    }
    await auditAccess(db, admin.user.id, "journal.editor.create", data.id);
    return NextResponse.json(
      { editor: data },
      { status: 201, headers: PRIVATE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "Editor setup could not finish. Check the migration and connection before retrying.",
      },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
}
