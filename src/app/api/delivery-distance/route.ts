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
    distance: number // em metros, seguindo as vias
    duration: number // em segundos
  }>
}

const DEFAULT_ORIGIN = 'Rua Vidal de Negreiros, 364 - Jardim Cearense, Fortaleza/CE'

async function geocodeAddress(query: string): Promise<NominatimResult | null> {
  const normalized = /fortaleza|ceará|ceara|\/ce/i.test(query)
    ? query
    : `${query}, Fortaleza, CE, Brasil`

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(
    normalized
  )}`

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'WicakesApp/1.0 (contato@wicakes.local)',
      'Accept-Language': 'pt-BR,pt;q=0.9',
    },
    cache: 'no-store',
  })

  if (!res.ok) return null
  const data = (await res.json()) as NominatimResult[]
  return Array.isArray(data) && data.length > 0 ? data[0] : null
}

async function getRoadDistanceKm(
  originLat: string,
  originLon: string,
  destLat: string,
  destLon: string
): Promise<number | null> {
  const coords = `${originLon},${originLat};${destLon},${destLat}`
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'WicakesApp/1.0 (contato@wicakes.local)',
    },
    cache: 'no-store',
  })

  if (!res.ok) return null
  const data = (await res.json()) as OsrmRouteResponse
  const meters = data.routes?.[0]?.distance
  if (typeof meters !== 'number' || Number.isNaN(meters)) return null

  return Number((meters / 1000).toFixed(1))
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
        // Mantém DEFAULT_ORIGIN caso não consiga ler settings
      }
    }

    const originGeo = await geocodeAddress(originAddress)
    if (!originGeo) {
      return NextResponse.json(
        { error: 'Não foi possível localizar o endereço do ponto comercial da WI CAKES.' },
        { status: 404 }
      )
    }

    const destGeo = await geocodeAddress(destinationAddress)
    if (!destGeo) {
      return NextResponse.json(
        {
          error:
            'Endereço não encontrado no mapa. Tente incluir rua, número e bairro (ex: Rua X, 123 - Mondubim, Fortaleza/CE).',
        },
        { status: 404 }
      )
    }

    const roadKm = await getRoadDistanceKm(
      originGeo.lat,
      originGeo.lon,
      destGeo.lat,
      destGeo.lon
    )

    if (roadKm === null) {
      return NextResponse.json(
        {
          error:
            'Não foi possível calcular a rota pelas ruas no momento. Tente novamente ou informe o km manualmente.',
        },
        { status: 502 }
      )
    }

    return NextResponse.json({
      distanceKm: roadKm,
      originAddress,
      matchedDestination: destGeo.display_name || destinationAddress,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro interno ao calcular distância'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}