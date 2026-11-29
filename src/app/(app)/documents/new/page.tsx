import {redirect} from "next/navigation";
import { guardPage } from "@/lib/page-guard";
export default async function NewDocument(){
  await guardPage();redirect("/drive/new");}
