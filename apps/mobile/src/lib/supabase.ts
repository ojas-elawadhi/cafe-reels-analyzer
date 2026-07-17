import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

import { config, isDemoMode } from "./config";

export const supabase = isDemoMode
  ? null
  : createClient(config.supabaseUrl, config.supabaseKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });

export async function accessToken(): Promise<string> {
  if (!supabase) return "demo";
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.access_token;
  const result = await supabase.auth.signInAnonymously();
  if (result.error || !result.data.session) {
    throw new Error(result.error?.message ?? "Could not start an anonymous session.");
  }
  return result.data.session.access_token;
}
