import {create} from 'zustand';
interface State {datasetId:string;selected:string[];inspected:string|null;collapsed:boolean;setDataset:(id:string)=>void;toggle:(id:string)=>void;select:(ids:string[])=>void;inspect:(id:string|null)=>void;collapse:()=>void}
// Deliberately memory-only: no research metadata in localStorage.
export const useWorkspace=create<State>((set)=>({datasetId:'',selected:[],inspected:null,collapsed:false,setDataset:(datasetId)=>set({datasetId,selected:[],inspected:null}),toggle:(id)=>set(s=>({selected:s.selected.includes(id)?s.selected.filter(x=>x!==id):[...s.selected,id]})),select:(selected)=>set({selected}),inspect:(inspected)=>set({inspected}),collapse:()=>set(s=>({collapsed:!s.collapsed}))}));
