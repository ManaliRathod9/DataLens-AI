import type {Metadata} from 'next';
import './globals.css';
import {Providers} from '@/components/providers';
import {Shell} from '@/components/shell';
export const metadata:Metadata={title:'DataLens AI · Research workspace',description:'Find your data. Understand your data. Trust your data. A private, local research workspace.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><Providers><Shell>{children}</Shell></Providers></body></html>;}
