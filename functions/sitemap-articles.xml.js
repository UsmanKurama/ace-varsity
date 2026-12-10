// Cloudflare Pages Function: /sitemap-articles.xml  (published articles + topics only)
import { sitemapXml } from './_lib/articles-seo.js';
const SB_URL = 'https://tdxvvurjzajilfltqrqj.supabase.co';
const SB_KEY_FALLBACK = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRkeHZ2dXJqemFqaWxmbHRxcnFqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY1MjQ0MjIsImV4cCI6MjEwMjEwMDQyMn0.yGGJSZukaRNLhXpm_azUbmpkQvS-yQKPe-ySNvkuvB0';

async function rpc(env, name, body) {
  const key = env.SUPABASE_ANON_KEY || SB_KEY_FALLBACK;
  const r = await fetch(`${env.SUPABASE_URL || SB_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return r.json();
}
export async function onRequestGet({ env }) {
  let articles = [], topics = [];
  try { [articles, topics] = await Promise.all([rpc(env, 'article_sitemap_feed', { p_limit: 5000 }), rpc(env, 'article_popular_tags', { p_limit: 100 })]); } catch (_) { /* serve what we have */ }
  return new Response(sitemapXml(articles, topics), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=900, s-maxage=3600' } });
}
