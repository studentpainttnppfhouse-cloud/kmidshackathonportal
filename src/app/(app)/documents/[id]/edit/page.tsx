import {redirect} from "next/navigation";
import { guardPage } from "@/lib/page-guard";
export default async function Legacy({params}:{params:Promise<{id:string}>}){
  await guardPage();const {id}=await params;redirect(`/drive/${id}?edit=1`);}
