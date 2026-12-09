import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({ error: 'This programme is no longer offered. Please contact Manoyuti with any questions.' }, { status: 410 });
}
