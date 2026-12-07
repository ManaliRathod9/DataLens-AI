import { NextRequest } from 'next/server';
export const dynamic = 'force-dynamic';
const allowedOrigins = (process.env.DATALENS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000').split(',');
const backend = process.env.DATALENS_BACKEND_URL || (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:8000' : '');
async function proxy(request: NextRequest, { params }: { params: Promise<{path: string[]}> }) {
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin && !allowedOrigins.includes(origin)) return Response.json({error:{message:'Untrusted origin.'}}, {status:403});
  const { path } = await params;
  if (path.some(p => p === '..' || p.includes('/') || p.includes('\\'))) return new Response(null, {status:400});
  const headers = new Headers();
  if(request.headers.get('content-type')) headers.set('content-type',request.headers.get('content-type')!);
  if(process.env.DATALENS_API_TOKEN) headers.set('X-DataLens-Token',process.env.DATALENS_API_TOKEN);
  try {
    if (!backend) return Response.json({error:{message:'The DataLens API route is not configured for this deployment.'}},{status:503});
    const response = await fetch(`${backend}/api/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`, {method:request.method, headers, body:['GET','HEAD'].includes(request.method)?undefined:await request.arrayBuffer(), cache:'no-store', signal:AbortSignal.timeout(180000)});
    const out = new Headers({'Cache-Control':'no-store'});
    for(const key of ['content-type','content-disposition']) if(response.headers.get(key)) out.set(key,response.headers.get(key)!);
    return new Response(response.body,{status:response.status,headers:out});
  } catch { return Response.json({error:{message:'The DataLens API is temporarily unavailable. Please retry shortly.'}},{status:503}); }
}
export {proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE};
