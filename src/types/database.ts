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
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ai_rate_limit: {
        Row: {
          count: number
          fn: string
          user_id: string
          window_start: string
        }
        Insert: {
          count?: number
          fn: string
          user_id: string
          window_start?: string
        }
        Update: {
          count?: number
          fn?: string
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      app_suggestions: {
        Row: {
          area: string
          author_name: string
          barbershop_id: string
          body: string
          created_at: string
          id: string
          reply: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          area: string
          author_name: string
          barbershop_id: string
          body: string
          created_at?: string
          id?: string
          reply?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          area?: string
          author_name?: string
          barbershop_id?: string
          body?: string
          created_at?: string
          id?: string
          reply?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_suggestions_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          manage_token: string
          client_changed_at: string | null
          client_change: string | null
          reschedule_count: number
          barber_id: string | null
          barber_name: string
          barbershop_id: string
          client_email: string | null
          client_name: string
          client_phone: string
          created_at: string
          date: string
          duration_min: number
          id: string
          membership_type: string | null
          notes: string | null
          paid_at: string | null
          payment_method: string | null
          payment_status: string | null
          price: number | null
          rating: number | null
          reminded_at: string | null
          review_requested_at: string | null
          recurrence_id: string | null
          recurrence_every_days: number | null
          review: string | null
          service_category: string | null
          service_id: string | null
          service_ids: string[] | null
          service_name: string
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          time: string
          transferred_to: string | null
          user_id: string | null
        }
        Insert: {
          manage_token?: string
          client_changed_at?: string | null
          client_change?: string | null
          reschedule_count?: number
          barber_id?: string | null
          barber_name: string
          barbershop_id: string
          client_email?: string | null
          client_name: string
          client_phone: string
          created_at?: string
          date: string
          duration_min?: number
          id?: string
          membership_type?: string | null
          notes?: string | null
          paid_at?: string | null
          payment_method?: string | null
          payment_status?: string | null
          price?: number | null
          rating?: number | null
          reminded_at?: string | null
          review_requested_at?: string | null
          recurrence_id?: string | null
          recurrence_every_days?: number | null
          review?: string | null
          service_category?: string | null
          service_id?: string | null
          service_ids?: string[] | null
          service_name: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          time: string
          transferred_to?: string | null
          user_id?: string | null
        }
        Update: {
          manage_token?: string
          client_changed_at?: string | null
          client_change?: string | null
          reschedule_count?: number
          barber_id?: string | null
          barber_name?: string
          barbershop_id?: string
          client_email?: string | null
          client_name?: string
          client_phone?: string
          created_at?: string
          date?: string
          duration_min?: number
          id?: string
          membership_type?: string | null
          notes?: string | null
          paid_at?: string | null
          payment_method?: string | null
          payment_status?: string | null
          price?: number | null
          rating?: number | null
          reminded_at?: string | null
          review_requested_at?: string | null
          recurrence_id?: string | null
          recurrence_every_days?: number | null
          review?: string | null
          service_category?: string | null
          service_id?: string | null
          service_ids?: string[] | null
          service_name?: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          time?: string
          transferred_to?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointments_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbershop_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_audit_log: {
        Row: {
          created_at: string
          email: string
          event: string
          id: string
          ip: string | null
        }
        Insert: {
          created_at?: string
          email: string
          event: string
          id?: string
          ip?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          event?: string
          id?: string
          ip?: string | null
        }
        Relationships: []
      }
      barbershop_invites: {
        Row: {
          barbershop_id: string
          bio: string
          created_at: string
          email: string
          expires_at: string
          id: string
          name: string
          role: string
          specialty: string
          status: string
          token: string
        }
        Insert: {
          barbershop_id: string
          bio?: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          name: string
          role?: string
          specialty?: string
          status?: string
          token?: string
        }
        Update: {
          barbershop_id?: string
          bio?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          name?: string
          role?: string
          specialty?: string
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "barbershop_invites_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barbershop_members: {
        Row: {
          active: boolean
          avatar: string | null
          barbershop_id: string
          bio: string
          commission_percent: number
          cut_duration_minutes: number
          id: string
          joined_at: string
          name: string
          role: string
          specialty: string
          user_id: string | null
          work_end: string | null
          work_start: string | null
        }
        Insert: {
          active?: boolean
          avatar?: string | null
          barbershop_id: string
          bio?: string
          commission_percent?: number
          cut_duration_minutes?: number
          id?: string
          joined_at?: string
          name: string
          role?: string
          specialty?: string
          user_id?: string | null
          work_end?: string | null
          work_start?: string | null
        }
        Update: {
          active?: boolean
          avatar?: string | null
          barbershop_id?: string
          bio?: string
          commission_percent?: number
          cut_duration_minutes?: number
          id?: string
          joined_at?: string
          name?: string
          role?: string
          specialty?: string
          user_id?: string | null
          work_end?: string | null
          work_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "barbershop_members_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barbershops: {
        Row: {
          self_cancel_hours: number | null
          reviews_enabled: boolean
          loyalty_enabled: boolean
          loyalty_goal: number
          loyalty_reward: string
          loyalty_since: string | null
          packages_enabled: boolean
          birthdays_enabled: boolean
          accent_color: string
          active: boolean
          address: string
          cancellation_policy: Json | null
          city: string
          close_time: string
          club_pix_key: string
          cover_image: string | null
          created_at: string
          custom_domain: string | null
          description: string
          embed_key: string
          id: string
          instagram: string
          logo_text: string
          name: string
          open_time: string
          store_enabled: boolean
          google_review_url: string | null
          monthly_goal: number | null
          bump_enabled: boolean
          phone: string
          primary_color: string
          saas_account_id: string
          site_type: string
          slug: string
          state: string
          tagline: string
          whatsapp: string
        }
        Insert: {
          self_cancel_hours?: number | null
          reviews_enabled?: boolean
          loyalty_enabled?: boolean
          loyalty_goal?: number
          loyalty_reward?: string
          loyalty_since?: string | null
          packages_enabled?: boolean
          birthdays_enabled?: boolean
          accent_color?: string
          active?: boolean
          address?: string
          cancellation_policy?: Json | null
          city?: string
          close_time?: string
          club_pix_key?: string
          cover_image?: string | null
          created_at?: string
          custom_domain?: string | null
          description?: string
          embed_key: string
          id?: string
          instagram?: string
          logo_text?: string
          name: string
          open_time?: string
          store_enabled?: boolean
          google_review_url?: string | null
          monthly_goal?: number | null
          bump_enabled?: boolean
          phone?: string
          primary_color?: string
          saas_account_id: string
          site_type?: string
          slug: string
          state?: string
          tagline?: string
          whatsapp?: string
        }
        Update: {
          self_cancel_hours?: number | null
          reviews_enabled?: boolean
          loyalty_enabled?: boolean
          loyalty_goal?: number
          loyalty_reward?: string
          loyalty_since?: string | null
          packages_enabled?: boolean
          birthdays_enabled?: boolean
          accent_color?: string
          active?: boolean
          address?: string
          cancellation_policy?: Json | null
          city?: string
          close_time?: string
          club_pix_key?: string
          cover_image?: string | null
          created_at?: string
          custom_domain?: string | null
          description?: string
          embed_key?: string
          id?: string
          instagram?: string
          logo_text?: string
          name?: string
          open_time?: string
          store_enabled?: boolean
          google_review_url?: string | null
          monthly_goal?: number | null
          bump_enabled?: boolean
          phone?: string
          primary_color?: string
          saas_account_id?: string
          site_type?: string
          slug?: string
          state?: string
          tagline?: string
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "barbershops_saas_account_id_fkey"
            columns: ["saas_account_id"]
            isOneToOne: false
            referencedRelation: "saas_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      client_memberships: {
        Row: {
          barbershop_id: string
          cancelled_at: string | null
          client_id: string
          id: string
          membership_id: string
          renewed_at: string | null
          started_at: string
          status: string
          stripe_subscription_id: string | null
        }
        Insert: {
          barbershop_id: string
          cancelled_at?: string | null
          client_id: string
          id?: string
          membership_id: string
          renewed_at?: string | null
          started_at?: string
          status?: string
          stripe_subscription_id?: string | null
        }
        Update: {
          barbershop_id?: string
          cancelled_at?: string | null
          client_id?: string
          id?: string
          membership_id?: string
          renewed_at?: string | null
          started_at?: string
          status?: string
          stripe_subscription_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_memberships_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_memberships_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_memberships_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          birth_day: number | null
          birth_month: number | null
          barbershop_id: string
          created_at: string
          email: string | null
          id: string
          last_visit: string | null
          membership_type: string | null
          name: string
          notes: string | null
          phone: string
          reactivation_contacted_at: string | null
          total_visits: number
        }
        Insert: {
          birth_day?: number | null
          birth_month?: number | null
          barbershop_id: string
          created_at?: string
          email?: string | null
          id?: string
          last_visit?: string | null
          membership_type?: string | null
          name: string
          notes?: string | null
          phone: string
          reactivation_contacted_at?: string | null
          total_visits?: number
        }
        Update: {
          birth_day?: number | null
          birth_month?: number | null
          barbershop_id?: string
          created_at?: string
          email?: string | null
          id?: string
          last_visit?: string | null
          membership_type?: string | null
          name?: string
          notes?: string | null
          phone?: string
          reactivation_contacted_at?: string | null
          total_visits?: number
        }
        Relationships: [
          {
            foreignKeyName: "clients_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      club_subscribers: {
        Row: {
          active: boolean
          barbershop_id: string
          billing_day: number
          created_at: string
          id: string
          membership_id: string | null
          name: string
          paid_until: string | null
          phone: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          barbershop_id: string
          billing_day?: number
          created_at?: string
          id?: string
          membership_id?: string | null
          name: string
          paid_until?: string | null
          phone?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          barbershop_id?: string
          billing_day?: number
          created_at?: string
          id?: string
          membership_id?: string | null
          name?: string
          paid_until?: string | null
          phone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_subscribers_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_subscribers_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      frete_log_registros: {
        Row: {
          caminhao_desc: string | null
          caminhao_placa: string | null
          container1: string | null
          container2: string | null
          created_at: string | null
          data: string | null
          destino: string | null
          id: string
          janela_fim: string | null
          janela_ini: string | null
          motorista: string | null
          observacoes: string | null
          origem: string | null
          terminal: string | null
          terminal_ativo: boolean | null
          tipo_calculo: string | null
          tipo_trabalho: string | null
          titulo: string
          updated_at: string | null
          user_id: string
          valor_bruto: number | null
        }
        Insert: {
          caminhao_desc?: string | null
          caminhao_placa?: string | null
          container1?: string | null
          container2?: string | null
          created_at?: string | null
          data?: string | null
          destino?: string | null
          id?: string
          janela_fim?: string | null
          janela_ini?: string | null
          motorista?: string | null
          observacoes?: string | null
          origem?: string | null
          terminal?: string | null
          terminal_ativo?: boolean | null
          tipo_calculo?: string | null
          tipo_trabalho?: string | null
          titulo?: string
          updated_at?: string | null
          user_id: string
          valor_bruto?: number | null
        }
        Update: {
          caminhao_desc?: string | null
          caminhao_placa?: string | null
          container1?: string | null
          container2?: string | null
          created_at?: string | null
          data?: string | null
          destino?: string | null
          id?: string
          janela_fim?: string | null
          janela_ini?: string | null
          motorista?: string | null
          observacoes?: string | null
          origem?: string | null
          terminal?: string | null
          terminal_ativo?: boolean | null
          tipo_calculo?: string | null
          tipo_trabalho?: string | null
          titulo?: string
          updated_at?: string | null
          user_id?: string
          valor_bruto?: number | null
        }
        Relationships: []
      }
      frete_log_terminais: {
        Row: {
          created_at: string | null
          id: string
          nome: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          nome: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          nome?: string
          user_id?: string
        }
        Relationships: []
      }
      memberships: {
        Row: {
          active: boolean
          barbershop_id: string
          benefits: string[]
          created_at: string
          id: string
          name: string
          period: string
          price: number
          stripe_price_id: string | null
          subscriber_count: number
        }
        Insert: {
          active?: boolean
          barbershop_id: string
          benefits?: string[]
          created_at?: string
          id?: string
          name: string
          period: string
          price: number
          stripe_price_id?: string | null
          subscriber_count?: number
        }
        Update: {
          active?: boolean
          barbershop_id?: string
          benefits?: string[]
          created_at?: string
          id?: string
          name?: string
          period?: string
          price?: number
          stripe_price_id?: string | null
          subscriber_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "memberships_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      processed_stripe_events: {
        Row: {
          event_id: string
          processed_at: string
          type: string | null
        }
        Insert: {
          event_id: string
          processed_at?: string
          type?: string | null
        }
        Update: {
          event_id?: string
          processed_at?: string
          type?: string | null
        }
        Relationships: []
      }
      waitlist: {
        Row: {
          id: string
          barbershop_id: string
          barber_id: string | null
          date: string
          period: string
          client_name: string
          client_phone: string
          status: string
          notified_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: Record<string, never>
        Update: { status?: string; notified_at?: string | null }
        Relationships: []
      }
      package_uses: {
        Row: {
          id: string
          barbershop_id: string
          package_id: string
          appointment_id: string | null
          original_price: number | null
          used_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          barbershop_id?: string
          package_id?: string
          appointment_id?: string | null
          original_price?: number | null
          used_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          barbershop_id?: string
          package_id?: string
          appointment_id?: string | null
          original_price?: number | null
          used_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      client_packages: {
        Row: {
          id: string
          barbershop_id: string
          client_id: string
          name: string
          total_uses: number
          price: number
          sold_on: string
          sold_by: string | null
          cancelled_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          barbershop_id: string
          client_id: string
          name: string
          total_uses: number
          price: number
          sold_on?: string
          sold_by?: string | null
          cancelled_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          barbershop_id?: string
          client_id?: string
          name?: string
          total_uses?: number
          price?: number
          sold_on?: string
          sold_by?: string | null
          cancelled_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      schedule_blocks: {
        Row: {
          barbershop_id: string
          barber_id: string | null
          created_at: string
          created_by: string | null
          date_from: string | null
          date_to: string | null
          end_time: string | null
          id: string
          reason: string
          start_time: string | null
          weekdays: number[] | null
        }
        Insert: {
          barbershop_id: string
          barber_id?: string | null
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          end_time?: string | null
          id?: string
          reason?: string
          start_time?: string | null
          weekdays?: number[] | null
        }
        Update: {
          barbershop_id?: string
          barber_id?: string | null
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          end_time?: string | null
          id?: string
          reason?: string
          start_time?: string | null
          weekdays?: number[] | null
        }
        Relationships: []
      }
      fixed_slots: {
        Row: {
          id: string
          barbershop_id: string
          barber_id: string | null
          anchor_date: string
          every_days: number
          time: string
          duration_min: number
          client_name: string
          active: boolean
          created_at: string
          stopped_at: string | null
        }
        Insert: {
          id: string
          barbershop_id: string
          barber_id?: string | null
          anchor_date: string
          every_days: number
          time: string
          duration_min?: number
          client_name?: string
          active?: boolean
          stopped_at?: string | null
        }
        Update: { active?: boolean; stopped_at?: string | null }
        Relationships: []
      }
      plaque_claims: {
        Row: {
          id: string
          barbershop_id: string
          month: string
          revenue: number
          name_on_plaque: string
          recipient: string
          phone: string
          cep: string
          address: string
          city: string
          state: string
          status: 'pedida' | 'enviada' | 'entregue'
          requested_by: string | null
          created_at: string
          shipped_at: string | null
        }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      commission_payouts: {
        Row: {
          id: string
          barbershop_id: string
          barber_id: string
          week_start: string
          revenue: number
          amount: number
          paid_at: string
          paid_by: string | null
        }
        Insert: { barbershop_id: string; barber_id: string; week_start: string; revenue: number; amount: number }
        Update: Record<string, never>
        Relationships: []
      }
      expenses: {
        Row: {
          id: string
          barbershop_id: string
          description: string
          category: string
          amount: number
          date: string
          recurring: boolean
          ends_on: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          barbershop_id: string
          description: string
          category: string
          amount: number
          date: string
          recurring?: boolean
          ends_on?: string | null
        }
        Update: {
          description?: string
          category?: string
          amount?: number
          date?: string
          recurring?: boolean
          ends_on?: string | null
        }
        Relationships: []
      }
      shop_pix_keys: {
        Row: { barbershop_id: string; key_type: string; pix_key: string; holder_name: string; city: string; updated_at: string }
        Insert: { barbershop_id: string; key_type: string; pix_key: string; holder_name: string; city: string; updated_at?: string }
        Update: { barbershop_id?: string; key_type?: string; pix_key?: string; holder_name?: string; city?: string; updated_at?: string }
        Relationships: []
      }
      own_pix_charges: {
        Row: { id: string; barbershop_id: string; order_id: string | null; appointment_id: string | null; amount: number; confirmed_at: string | null; confirmed_by: string | null; created_at: string }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      online_payments: {
        Row: {
          id: string
          order_id: string | null
          appointment_id: string | null
          barbershop_id: string
          status: string
          amount: number
          platform_fee: number
          mp_preference_id: string | null
          mp_fee: number | null
          mp_payment_id: string | null
          method: string | null
          paid_at: string | null
          refunded_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      product_sales: {
        Row: {
          appointment_id: string | null
          barbershop_id: string
          cancel_reason: string | null
          client_name: string
          client_phone: string
          created_at: string
          id: string
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          status: string
          total: number
          unit_cost: number | null
          unit_price: number
          updated_at: string
        }
        Insert: {
          appointment_id?: string | null
          barbershop_id: string
          cancel_reason?: string | null
          client_name: string
          client_phone: string
          created_at?: string
          id?: string
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          status?: string
          unit_cost?: number | null
          unit_price: number
          updated_at?: string
        }
        Update: {
          appointment_id?: string | null
          barbershop_id?: string
          cancel_reason?: string | null
          client_name?: string
          client_phone?: string
          created_at?: string
          id?: string
          order_id?: string
          product_id?: string
          product_name?: string
          quantity?: number
          status?: string
          unit_cost?: number | null
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_sales_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_sales_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          barbershop_id: string
          category: string
          cost: number | null
          created_at: string
          description: string
          id: string
          image_urls: string[]
          low_stock_at: number
          name: string
          price: number
          stock: number
          updated_at: string
          visible_on_site: boolean
          in_bump: boolean
        }
        Insert: {
          active?: boolean
          barbershop_id: string
          category?: string
          cost?: number | null
          created_at?: string
          description?: string
          id?: string
          image_urls?: string[]
          low_stock_at?: number
          name: string
          price: number
          stock?: number
          updated_at?: string
          visible_on_site?: boolean
          in_bump?: boolean
        }
        Update: {
          active?: boolean
          barbershop_id?: string
          category?: string
          cost?: number | null
          created_at?: string
          description?: string
          id?: string
          image_urls?: string[]
          low_stock_at?: number
          name?: string
          price?: number
          stock?: number
          updated_at?: string
          visible_on_site?: boolean
          in_bump?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "products_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          barbershop_id: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          barbershop_id: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          barbershop_id?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_hits: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        Insert: {
          count: number
          key: string
          window_start: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      saas_accounts: {
        Row: {
          barbershop_id: string | null
          barbershop_name: string
          barbershop_slug: string
          cancel_at: string | null
          created_at: string
          id: string
          last_login_at: string | null
          mp_paid_at: string | null
          mp_authorized_at: string | null
          mp_payer_email: string | null
          mp_pending_plan: string | null
          mp_preapproval_id: string | null
          owner_name: string
          past_due_since: string | null
          plan: string | null
          plan_started_at: string | null
          plan_status: string | null
          seen_announcements: string[]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          trial_ends_at: string | null
          trial_reminder_sent_at: string | null
          user_id: string
        }
        Insert: {
          mp_paid_at?: string | null
          mp_authorized_at?: string | null
          mp_payer_email?: string | null
          mp_pending_plan?: string | null
          mp_preapproval_id?: string | null
          barbershop_id?: string | null
          barbershop_name: string
          barbershop_slug: string
          cancel_at?: string | null
          created_at?: string
          id?: string
          last_login_at?: string | null
          owner_name: string
          past_due_since?: string | null
          plan?: string | null
          plan_started_at?: string | null
          plan_status?: string | null
          seen_announcements?: string[]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          trial_reminder_sent_at?: string | null
          user_id: string
        }
        Update: {
          mp_paid_at?: string | null
          mp_authorized_at?: string | null
          mp_payer_email?: string | null
          mp_pending_plan?: string | null
          mp_preapproval_id?: string | null
          barbershop_id?: string | null
          barbershop_name?: string
          barbershop_slug?: string
          cancel_at?: string | null
          created_at?: string
          id?: string
          last_login_at?: string | null
          owner_name?: string
          past_due_since?: string | null
          plan?: string | null
          plan_started_at?: string | null
          plan_status?: string | null
          seen_announcements?: string[]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          trial_reminder_sent_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saas_accounts_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          active: boolean
          barbershop_id: string
          category: string
          created_at: string
          description: string
          duration_min: number
          id: string
          name: string
          price: number
        }
        Insert: {
          active?: boolean
          barbershop_id: string
          category?: string
          created_at?: string
          description?: string
          duration_min: number
          id?: string
          name: string
          price: number
        }
        Update: {
          active?: boolean
          barbershop_id?: string
          category?: string
          created_at?: string
          description?: string
          duration_min?: number
          id?: string
          name?: string
          price?: number
        }
        Relationships: [
          {
            foreignKeyName: "services_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ai_gate: { Args: { p_fn: string; p_limit: number }; Returns: string }
      appointment_time_range: {
        Args: { p_date: string; p_dur: number; p_time: string }
        Returns: unknown
      }
      assert_barbershop_owner: {
        Args: { p_barbershop_id: string }
        Returns: undefined
      }
      create_saas_account: {
        Args: {
          p_barb_name: string
          p_barb_slug: string
          p_embed_key: string
          p_owner_name: string
          p_user_id: string
        }
        Returns: {
          barbershop_id: string | null
          barbershop_name: string
          barbershop_slug: string
          cancel_at: string | null
          created_at: string
          id: string
          last_login_at: string | null
          owner_name: string
          past_due_since: string | null
          plan: string | null
          plan_started_at: string | null
          plan_status: string | null
          seen_announcements: string[]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          trial_ends_at: string | null
          trial_reminder_sent_at: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "saas_accounts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      hit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      mark_announcement_seen: { Args: { p_key: string }; Returns: undefined }
      my_admin_barbershop_ids: { Args: never; Returns: string[] }
      my_barbershop_ids: { Args: never; Returns: string[] }
      public_barbershop_products: {
        Args: { p_barbershop_id: string }
        Returns: {
          available: number
          category: string
          description: string
          id: string
          image_urls: string[]
          in_bump: boolean
          name: string
          price: number
        }[]
      }
      public_store_mode: { Args: { p_barbershop_id: string }; Returns: string }
      public_store_pays_online: { Args: { p_barbershop_id: string }; Returns: boolean }
      public_shop_pays_own_pix: { Args: { p_barbershop_id: string }; Returns: boolean }
      public_own_pix_charge: {
        Args: { p_phone: string; p_appointment_id?: string | null; p_order_id?: string | null }
        Returns: { charge_id: string; key_type: string; pix_key: string; holder_name: string; city: string; amount: number }[]
      }
      set_own_pix_confirmed: { Args: { p_charge_id: string; p_confirmed: boolean }; Returns: undefined }
      claim_plaque: {
        Args: { p_barbershop_id: string; p_month: string; p_name_on_plaque: string; p_recipient: string; p_phone: string; p_cep: string; p_address: string; p_city: string; p_state: string }
        Returns: Database['public']['Tables']['plaque_claims']['Row']
      }
      transfer_appointment: {
        Args: { p_id: string; p_date: string; p_time: string; p_barber_id: string | null }
        Returns: Database['public']['Tables']['appointments']['Row']
      }
      platform_admin_overview: {
        Args: Record<string, never>
        Returns: Json
      }
      platform_admin_suggestions: {
        Args: Record<string, never>
        Returns: Json
      }
      platform_admin_answer_suggestion: {
        Args: { p_id: string; p_status: string; p_reply: string | null }
        Returns: undefined
      }
      ensure_fixed_appointments: {
        Args: { p_barbershop_id: string; p_days?: number }
        Returns: number
      }
      public_join_waitlist: {
        Args: { p_barbershop_id: string; p_date: string; p_client_name: string; p_client_phone: string; p_period?: string; p_barber_id?: string | null }
        Returns: string
      }
      public_payment_status: {
        Args: { p_payment_id: string }
        Returns: { status: string; has_appointment: boolean; has_order: boolean }[]
      }
      my_mp_connection: {
        Args: { p_barbershop_id: string }
        Returns: { connected: boolean; enabled: boolean; mp_user_id: number; connected_at: string }[]
      }
      set_mp_payment_enabled: { Args: { p_barbershop_id: string; p_enabled: boolean }; Returns: undefined }
      disconnect_mp: { Args: { p_barbershop_id: string }; Returns: undefined }
      public_place_product_order: {
        Args: {
          p_barbershop_id: string
          p_items: Json
          p_client_name: string
          p_client_phone: string
          p_appointment_id?: string
        }
        Returns: string
      }
      product_sales_by_month: {
        Args: { p_barbershop_id: string; p_from: string }
        Returns: {
          has_cost: boolean
          items: number
          month: string
          profit: number
          revenue: number
        }[]
      }
      public_shop_features: {
        Args: { p_barbershop_id: string }
        Returns: { self_cancel_hours: number | null; reviews_enabled: boolean }[]
      }
      public_manage_get: {
        Args: { p_token: string }
        Returns: Json
      }
      public_manage_cancel: {
        Args: { p_token: string }
        Returns: undefined
      }
      public_manage_reschedule: {
        Args: { p_token: string; p_date: string; p_time: string }
        Returns: undefined
      }
      public_manage_review: {
        Args: { p_token: string; p_rating: number; p_review?: string | null }
        Returns: undefined
      }
      use_package: {
        Args: { p_package_id: string }
        Returns: string
      }
      undo_package_use: {
        Args: { p_package_id: string }
        Returns: undefined
      }
      redeem_loyalty: {
        Args: { p_barbershop_id: string; p_phone: string }
        Returns: undefined
      }
      loyalty_status: {
        Args: { p_barbershop_id: string; p_phone: string; p_exclude?: string | null }
        Returns: { visits: number; goal: number; reward: string; rewards_available: number; progress: number }[]
      }
      public_schedule_blocks: {
        Args: { p_barber_id: string | null; p_barbershop_id: string; p_date: string }
        Returns: {
          slot_duration: number
          slot_time: string
        }[]
      }
      public_barber_busy_slots: {
        Args: { p_barber_id: string | null; p_barbershop_id: string; p_date: string }
        Returns: {
          slot_duration: number
          slot_time: string
        }[]
      }
      public_barbershop_by_slug: {
        Args: { p_slug: string }
        Returns: {
          accent_color: string
          active: boolean
          address: string
          cancellation_policy: Json
          city: string
          close_time: string
          cover_image: string
          custom_domain: string
          description: string
          id: string
          instagram: string
          logo_text: string
          name: string
          open_time: string
          phone: string
          primary_color: string
          site_type: string
          slug: string
          state: string
          tagline: string
          whatsapp: string
        }[]
      }
      public_barbershop_reviews: {
        Args: { p_barbershop_id: string }
        Returns: {
          client_label: string
          rating: number
          review: string
          review_date: string
        }[]
      }
      public_barbershop_team: {
        Args: { p_barbershop_id: string }
        Returns: {
          work_start: string | null
          work_end: string | null
          active: boolean
          avatar: string
          barbershop_id: string
          bio: string
          cut_duration_minutes: number
          id: string
          name: string
          specialty: string
        }[]
      }
      request_ip: { Args: never; Returns: string }
      search_appointments_by_contact: {
        Args: { p_email?: string; p_phone?: string }
        Returns: {
          appointment_date: string
          appointment_time: string
          barber_name: string
          id: string
          payment_status: string
          rating: number
          review: string
          service_name: string
          status: string
        }[]
      }
      submit_public_appointment_review: {
        Args: {
          work_end: string | null
          work_start: string | null
          p_appointment_id: string
          p_email?: string
          p_phone?: string
          p_rating: number
          p_review?: string
        }
        Returns: {
          id: string
          rating: number
          review: string
        }[]
      }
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
