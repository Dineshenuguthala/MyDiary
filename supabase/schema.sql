-- Vellum & Quill Diary — Supabase Schema
-- Run this SQL in your Supabase SQL Editor to enable multi-device cloud persistence.

create extension if not exists "pgcrypto";

create table if not exists public.diaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Personal Journal',
  last_page_number integer not null default 1,
  stopped_at_page integer not null default 1,
  active_ink_color text not null default 'blue-black',
  script_mode text not null default 'english',
  updated_at timestamptz not null default now()
);

create table if not exists public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references public.diaries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  title text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.diary_pages (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references public.diaries(id) on delete cascade,
  entry_id uuid references public.diary_entries(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_number integer not null,
  entry_date date not null,
  heading text not null default '',
  content_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  handwriting_strokes jsonb not null default '[]'::jsonb,
  page_images jsonb not null default '[]'::jsonb,
  sticky_notes jsonb not null default '[]'::jsonb,
  ink_color text not null default 'blue-black',
  bookmarked boolean not null default false,
  paper_seed integer not null default 1,
  written_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (diary_id, page_number)
);

create table if not exists public.voice_notes (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references public.diaries(id) on delete cascade,
  page_id uuid not null references public.diary_pages(id) on delete cascade,
  entry_id uuid references public.diary_entries(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Voice Memo',
  duration_sec integer not null default 0,
  storage_path text not null,
  mime_type text not null default 'audio/webm',
  created_at timestamptz not null default now()
);

-- Safe migrations if running against an existing database
alter table public.diaries add column if not exists stopped_at_page integer not null default 1;
alter table public.diaries add column if not exists script_mode text not null default 'english';
alter table public.diary_pages add column if not exists page_images jsonb not null default '[]'::jsonb;
alter table public.diary_pages add column if not exists sticky_notes jsonb not null default '[]'::jsonb;
alter table public.diary_pages add column if not exists written_at timestamptz;

-- Enable Row Level Security
alter table public.diaries enable row level security;
alter table public.diary_entries enable row level security;
alter table public.diary_pages enable row level security;
alter table public.voice_notes enable row level security;

create policy "Users manage own diaries" on public.diaries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own entries" on public.diary_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own pages" on public.diary_pages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own voice notes" on public.voice_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists idx_diary_pages_diary_page on public.diary_pages(diary_id, page_number);
create index if not exists idx_diary_pages_date on public.diary_pages(diary_id, entry_date);
create index if not exists idx_voice_notes_page on public.voice_notes(page_id);

-- Private storage bucket for voice notes
insert into storage.buckets (id, name, public)
values ('voice-notes', 'voice-notes', false)
on conflict (id) do nothing;

create policy "Users upload own voice notes" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'voice-notes' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users read own voice notes" on storage.objects
  for select to authenticated
  using (bucket_id = 'voice-notes' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users delete own voice notes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'voice-notes' and (storage.foldername(name))[1] = auth.uid()::text);
