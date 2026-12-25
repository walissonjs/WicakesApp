import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

interface NominatimResult {
  lat: string
  lon: string
  display_name?: string
}

interface OsrmRouteResponse {
  code?: string
  routes?: Array<{
    distance: number
    duration: number
  }>
}

// Endereço padrão da loja (ajuste se necessário)
const DEFAULT_ORIGIN =
  'Rua Vidal de Negreiros, 364 - Jardim Cearense, Fortaleza, CE, Brasil'

// Coordenadas de fallback da loja (evita falha se o Nominatim bloquear a origem)
const DEFAULT_ORIGIN_COORDS = {
  lat: '-3.8125',
  lon: '-38.5865',
  display_name: DEFAULT_ORIGIN,
}

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  // Fator 1.3 aproxima distância de rua a partir da linha reta
  return Number((R * c * 1.3).toFixed(1))
}

async function geocodeAddress(query: string): Promise<NominatimResult | null> {
  const base = query.trim()
  if (!base) return null

  const attempts = [
    /fortaleza|ceará|ceara|\/ce/i.test(base)
      ? base
      : `${base}, Fortaleza, CE, Brasil`,
    `${base}, Fortaleza, Ceará, Brasil`,
    base,
  ]

  for (const q of attempts) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&countrycodes=br&q=${encodeURIComponent(
        q
      )}`

      const res = await fetch(url, {
        headers: {
          'User-Agent': 'WicakesApp/1.0 (https://wicakes.vercel.app; contato@wicakes.local)',
          Accept: 'application/json',
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
        cache: 'no-store',
      })

      if (!res.ok) continue

      const data = (await res.json()) as NominatimResult[]
      if (Array.isArray(data) && data.length > 0) {
        return data[0]
      }
    } catch {
      // tenta a próxima variação
    }
  }

  return null
}

async function getRoadDistanceKm(
  originLat: string,
  originLon: string,
  destLat: string,
  destLon: string
): Promise<number | null> {
  try {
    const coords = `${originLon},${originLat};${destLon},${destLat}`
    const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'WicakesApp/1.0 (https://wicakes.vercel.app)',
      },
      cache: 'no-store',
    })

    if (!res.ok) return null

    const data = (await res.json()) as OsrmRouteResponse
    const meters = data.routes?.[0]?.distance
    if (typeof meters !== 'number' || Number.isNaN(meters)) return null

    return Number((meters / 1000).toFixed(1))
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { address?: string }
    const destinationAddress = (body.address || '').trim()

    if (!destinationAddress) {
      return NextResponse.json(
        { error: 'Informe o endereço de entrega para calcular a distância.' },
        { status: 400 }
      )
    }

    let originAddress = DEFAULT_ORIGIN

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (supabaseUrl && supabaseAnonKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseAnonKey)
        const { data } = await supabase
          .from('settings')
          .select('value')
          .eq('key', 'business_address')
          .maybeSingle()

        if (data?.value != null) {
          const parsed = String(data.value).replace(/^"|"$/g, '').trim()
          if (parsed) originAddress = parsed
        }
      } catch {
        // mantém DEFAULT_ORIGIN
      }
    }

    // Origem: tenta geocode; se falhar, usa coordenadas fixas da loja
    let originGeo = await geocodeAddress(originAddress)
    if (!originGeo) {
      originGeo = DEFAULT_ORIGIN_COORDS
    }

    const destGeo = await geocodeAddress(destinationAddress)
    if (!destGeo) {
      return NextResponse.json(
        {
          error:
            'Endereço não encontrado. Informe rua, número e bairro (ex.: Av. Godofredo Maciel, 1200 - Maraponga, Fortaleza/CE).',
        },
        { status: 404 }
      )
    }

    // 1ª tentativa: rota pelas ruas (OSRM)
    let distanceKm = await getRoadDistanceKm(
      originGeo.lat,
      originGeo.lon,
      destGeo.lat,
      destGeo.lon
    )

    // 2ª tentativa: distância aproximada (haversine × 1.3)
    if (distanceKm === null) {
      distanceKm = haversineKm(
        Number(originGeo.lat),
        Number(originGeo.lon),
        Number(destGeo.lat),
        Number(destGeo.lon)
      )
    }

    if (distanceKm === null || Number.isNaN(distanceKm)) {
      return NextResponse.json(
        {
          error:
            'Não foi possível calcular a distância agora. Digite o km manualmente.',
        },
        { status: 502 }
      )
    }

    return NextResponse.json({
      distanceKm,
      originAddress,
      matchedDestination: destGeo.display_name || destinationAddress,
    })
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Erro interno ao calcular distância'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}