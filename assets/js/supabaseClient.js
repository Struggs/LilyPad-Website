import { createClient } from '@supabase/supabase-js'

// get environment variables
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// create the Supabase client
export const supabase = createClient(
    supabaseUrl,
    supabasePublishableKey
)

export async function checkSupabaseConnection() {
    const response = await fetch(new URL('/auth/v1/settings', supabaseUrl), {
        headers: { apikey: supabasePublishableKey },
        signal: AbortSignal.timeout(5000)
    })

    if (response.status !== 200) {
        throw new Error('Unexpected Auth response status')
    }

    const settings = await response.json()
    if (typeof settings?.disable_signup !== 'boolean') {
        throw new Error('Unexpected Auth settings response')
    }
}
