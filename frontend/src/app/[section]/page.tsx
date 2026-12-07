import {Workspace} from '@/components/workspace';
import {notFound} from 'next/navigation';
const sections=['datasets','dataset-compare','search','categories','assistant','verification','quality','codebooks','variable-builder','compare','sample-size','collections','reports','settings'];
export function generateStaticParams(){return sections.map(section=>({section}));}
export default async function Page({params}:{params:Promise<{section:string}>}){const {section}=await params;if(!sections.includes(section))notFound();return <Workspace section={section}/>;}
