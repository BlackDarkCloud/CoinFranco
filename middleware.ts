import { NextResponse, type NextRequest } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { createServerClient } from '@supabase/ssr';
import { routing } from './i18n/routing';

const intl = createIntlMiddleware(routing);

// Paths (after the locale) that require a signed-in user.
const PROTECTED = ['/compte', '/vendeur', '/commandes', '/admin', '/marche/publier', '/paiement'];

export async function middleware(request: NextRequest) {
  const response = intl(request);

  // If next-intl is redirecting (e.g. "/" -> "/fr"), let it.
  if (response.headers.get('location')) return response;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        }
      }
    }
  );

  // Refreshes the session cookie when needed. Do not remove.
  const {
    data: { user }
  } = await supabase.auth.getUser();

  const [, locale, ...rest] = request.nextUrl.pathname.split('/');
  const path = '/' + rest.join('/');
  if (!user && PROTECTED.some((p) => path === p || path.startsWith(p + '/'))) {
    const url = request.nextUrl.clone();
    url.pathname = `/${locale || routing.defaultLocale}/connexion`;
    url.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ['/((?!api|auth|_next|_vercel|.*\\..*).*)']
};
