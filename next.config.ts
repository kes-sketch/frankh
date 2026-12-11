import type { NextConfig } from "next";

const withNextIntl = require('next-intl/plugin')('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  compress: true,
  serverExternalPackages: ['pdfkit', 'fontkit', '@swc/helpers', 'sharp'],
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
  turbopack: {},

  images: {
    loader: 'custom',
    loaderFile: './src/lib/imageLoader.ts',
    deviceSizes: [384, 640, 1080, 1600],
    imageSizes: [64, 128, 256],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.r2.dev',
      },
      {
        protocol: 'https',
        hostname: '**.r2.cloudflarestorage.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'frankhausgeraete.de',
      },
      {
        protocol: 'https',
        hostname: 'lenhaecarvaosilvadias.com',
      },
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/product-category/:path*',
        destination: '/produkt-kategorie/:path*',
        permanent: true,
      },
      {
        source: '/categoria-de-produto/:path*',
        destination: '/produkt-kategorie/:path*',
        permanent: true,
      },
      {
        source: '/categoria-produto/:path*',
        destination: '/produkt-kategorie/:path*',
        permanent: true,
      },
      {
        source: '/categorie-produit/:path*',
        destination: '/produkt-kategorie/:path*',
        permanent: true,
      },
      {
        source: '/etiquette-produit/:path*',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/:path*',
        destination: '/produkt/:path*',
        permanent: true,
      },
      {
        source: '/produto/:path*',
        destination: '/produkt/:path*',
        permanent: true,
      },
      {
        source: '/produit/:path*',
        destination: '/produkt/:path*',
        permanent: true,
      },
      {
        source: '/agb',
        destination: '/allgemeine-geschaeftsbedingungen-agb',
        permanent: true,
      },
      {
        source: '/datenschutz',
        destination: '/datenschutzrichtlinie',
        permanent: true,
      },
      {
        source: '/rueckgabe',
        destination: '/rueckgabe-und-rueckerstattung',
        permanent: true,
      },
      {
        source: '/zahlungsarten',
        destination: '/zahlungsart',
        permanent: true,
      },
      {
        source: '/about-us',
        destination: '/ueber-uns',
        permanent: true,
      },
      {
        source: '/team/:path*',
        destination: '/',
        permanent: true,
      },
      {
        source: '/pricing-table',
        destination: '/',
        permanent: true,
      },
      {
        source: '/blogs',
        destination: '/blog',
        permanent: true,
      },

      {
        source: '/wp-content/:path*',
        destination: '/',
        permanent: true,
      },
      {
        source: '/wp-json/:path*',
        destination: '/',
        permanent: true,
      },
      {
        source: '/wp-includes/:path*',
        destination: '/',
        permanent: true,
      },
      {
        source: '/wp-admin/:path*',
        destination: '/',
        permanent: true,
      }
    ];
  },
  async headers() {
    return [
      {
        // Apply security headers to all routes
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self' 'unsafe-inline' https://js.stripe.com https://*.js.stripe.com https://m.stripe.network https://www.paypal.com https://us.i.posthog.com https://us-assets.i.posthog.com https://www.googletagmanager.com https://www.google-analytics.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https://*.r2.dev https://*.r2.cloudflarestorage.com https://res.cloudinary.com https://*.cloudinary.com https://images.unsplash.com https://lenhaecarvaosilvadias.com https://*.supabase.co https://*.stripe.com https://www.google-analytics.com https://www.googletagmanager.com; media-src 'self' blob: https://*.r2.dev https://res.cloudinary.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://api.stripe.com https://r.stripe.com https://m.stripe.network https://m.stripe.com https://api-m.paypal.com https://*.supabase.co wss://*.supabase.co https://us.i.posthog.com https://us-assets.i.posthog.com https://www.google-analytics.com https://www.googletagmanager.com; frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://m.stripe.network https://www.paypal.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com https://maps.google.com; object-src 'none'; base-uri 'self'; form-action 'self' https://www.paypal.com https://*.stripe.com; frame-ancestors 'self';",
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
