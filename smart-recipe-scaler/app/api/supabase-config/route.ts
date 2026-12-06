import { NextResponse } from 'next/server';
import { connection } from 'next/server';

export async function GET() {
  await connection();

  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_PROJECT_URL ||
    ''
  ).trim();

  const anonKey = (
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  return NextResponse.json(
    {
      configured: Boolean(url && anonKey),
      url,
      anonKey,
    },
    { status: 200 }
  );
}
