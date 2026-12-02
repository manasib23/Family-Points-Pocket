// Generated from the database schema. Regenerate with:
//   npx supabase gen types typescript --project-id <your-project-id> > src/integrations/supabase/types.ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      cards: {
        Row: {
          annual_fee: number
          card_open_date: string
          created_at: string
          id: string
          member_id: string
          product: string
        }
        Insert: {
          annual_fee?: number
          card_open_date: string
          created_at?: string
          id?: string
          member_id: string
          product?: string
        }
        Update: {
          annual_fee?: number
          card_open_date?: string
          created_at?: string
          id?: string
          member_id?: string
          product?: string
        }
        Relationships: [
          {
            foreignKeyName: "cards_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_label_memory: {
        Row: {
          credit_key: string
          family_id: string
          id: string
          label_key: string
          updated_at: string
        }
        Insert: {
          credit_key: string
          family_id: string
          id?: string
          label_key: string
          updated_at?: string
        }
        Update: {
          credit_key?: string
          family_id?: string
          id?: string
          label_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_label_memory_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_usage: {
        Row: {
          amount_used: number
          auto_amount: number
          card_id: string
          credit_key: string
          id: string
          manual_amount: number | null
          marked_by: string | null
          period_start: string
          updated_at: string
        }
        Insert: {
          amount_used?: number
          auto_amount?: number
          card_id: string
          credit_key: string
          id?: string
          manual_amount?: number | null
          marked_by?: string | null
          period_start: string
          updated_at?: string
        }
        Update: {
          amount_used?: number
          auto_amount?: number
          card_id?: string
          credit_key?: string
          id?: string
          manual_amount?: number | null
          marked_by?: string | null
          period_start?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_usage_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
      families: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      family_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          code: string
          created_at: string
          created_by: string
          expires_at: string
          family_id: string
          id: string
          member_id: string
          revoked_at: string | null
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          code?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          family_id: string
          id?: string
          member_id: string
          revoked_at?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          code?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          family_id?: string
          id?: string
          member_id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "family_invites_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_invites_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      family_members: {
        Row: {
          created_at: string
          email: string | null
          family_id: string
          id: string
          name: string
          onboarded_at: string | null
          card_plan: string | null
          role: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          family_id: string
          id?: string
          name: string
          onboarded_at?: string | null
          card_plan?: string | null
          role?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          family_id?: string
          id?: string
          name?: string
          onboarded_at?: string | null
          card_plan?: string | null
          role?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "family_members_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      hidden_perks: {
        Row: {
          card_id: string
          created_at: string
          credit_key: string
        }
        Insert: {
          card_id: string
          created_at?: string
          credit_key: string
        }
        Update: {
          card_id?: string
          created_at?: string
          credit_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "hidden_perks_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_memory: {
        Row: {
          bucket: string
          family_id: string
          id: string
          merchant_key: string
          updated_at: string
        }
        Insert: {
          bucket: string
          family_id: string
          id?: string
          merchant_key: string
          updated_at?: string
        }
        Update: {
          bucket?: string
          family_id?: string
          id?: string
          merchant_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_memory_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      points_snapshots: {
        Row: {
          as_of_date: string | null
          available: number | null
          balance: number
          card_id: string
          id: string
          is_estimate: boolean
          pending: number | null
          recorded_at: string
          source: string
        }
        Insert: {
          as_of_date?: string | null
          available?: number | null
          balance: number
          card_id: string
          id?: string
          is_estimate?: boolean
          pending?: number | null
          recorded_at?: string
          source?: string
        }
        Update: {
          as_of_date?: string | null
          available?: number | null
          balance?: number
          card_id?: string
          id?: string
          is_estimate?: boolean
          pending?: number | null
          recorded_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "points_snapshots_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
      spend_unlocks: {
        Row: {
          card_id: string
          source: string
          unlocked_on: string | null
          year: number
        }
        Insert: {
          card_id: string
          source: string
          unlocked_on?: string | null
          year: number
        }
        Update: {
          card_id?: string
          source?: string
          unlocked_on?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "spend_unlocks_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
      statements: {
        Row: {
          card_id: string
          chase_buckets: Json
          chase_total: number
          created_at: string
          estimated_buckets: Json
          estimated_total: number
          id: string
          new_balance: number | null
          period_end: string
          period_start: string
        }
        Insert: {
          card_id: string
          chase_buckets?: Json
          chase_total: number
          created_at?: string
          estimated_buckets?: Json
          estimated_total?: number
          id?: string
          new_balance?: number | null
          period_end: string
          period_start: string
        }
        Update: {
          card_id?: string
          chase_buckets?: Json
          chase_total?: number
          created_at?: string
          estimated_buckets?: Json
          estimated_total?: number
          id?: string
          new_balance?: number | null
          period_end?: string
          period_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "statements_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          bucket: string | null
          card_id: string
          categorized_by: string | null
          category: string | null
          confidence: string | null
          confirmed: boolean
          created_at: string
          date: string
          dedupe_key: string | null
          id: string
          merchant_raw: string
          multiplier: number | null
          needs_review: boolean
          post_date: string | null
          reason: string | null
          tx_type: string | null
        }
        Insert: {
          amount: number
          bucket?: string | null
          card_id: string
          categorized_by?: string | null
          category?: string | null
          confidence?: string | null
          confirmed?: boolean
          created_at?: string
          date: string
          dedupe_key?: string | null
          id?: string
          merchant_raw: string
          multiplier?: number | null
          needs_review?: boolean
          post_date?: string | null
          reason?: string | null
          tx_type?: string | null
        }
        Update: {
          amount?: number
          bucket?: string | null
          card_id?: string
          categorized_by?: string | null
          category?: string | null
          confidence?: string | null
          confirmed?: boolean
          created_at?: string
          date?: string
          dedupe_key?: string | null
          id?: string
          merchant_raw?: string
          multiplier?: number | null
          needs_review?: boolean
          post_date?: string | null
          reason?: string | null
          tx_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invite: { Args: { _code: string }; Returns: string }
      card_family_id: { Args: { _card: string }; Returns: string }
      invite_preview: {
        Args: { _code: string }
        Returns: {
          family_name: string
          member_name: string
        }[]
      }
      is_family_admin: { Args: never; Returns: boolean }
      member_family_id: { Args: { _member: string }; Returns: string }
      my_family_id: { Args: never; Returns: string }
      finish_my_setup: { Args: never; Returns: undefined }
      set_my_name: { Args: { _name: string }; Returns: undefined }
      update_member: { Args: { _member: string; _name: string | null; _card_plan: string | null }; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
