-- Supabase가 제공하는 객체 중 마이그레이션과 raw query가 참조하는 것만 최소로 만든다.
CREATE SCHEMA auth;

CREATE TABLE auth.users (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email              text UNIQUE,
  raw_user_meta_data jsonb
);

CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULL::uuid';
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS 'SELECT NULL::text';

CREATE PUBLICATION supabase_realtime;
