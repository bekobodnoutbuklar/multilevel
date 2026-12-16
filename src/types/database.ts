/**
 * Database typing strategy
 * ---------------------------------------------------------------------------
 * The authoritative schema lives in `supabase/migrations`. To generate fully
 * precise TypeScript types from a live project run:
 *
 *   npx supabase gen types typescript --project-id <ref> > src/types/database.ts
 *
 * Until that command is run against a provisioned project, the client boundary
 * is intentionally permissive while every domain object consumed by the
 * application is strongly typed in `src/types/domain.ts`.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type PermissiveTable = {
  Row: Record<string, unknown>;
  Insert: Record<string, unknown>;
  Update: Record<string, unknown>;
  Relationships: [];
};

type PermissiveFunction = {
  Args: Record<string, unknown>;
  Returns: unknown;
};

export interface Database {
  public: {
    Tables: {
      [key: string]: PermissiveTable;
    };
    Views: Record<string, never>;
    Functions: {
      [key: string]: PermissiveFunction;
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type DatabaseTable = keyof Database['public']['Tables'];
