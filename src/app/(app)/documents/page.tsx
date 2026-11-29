import {redirect} from "next/navigation";
import { guardPage } from "@/lib/page-guard";
export default async function Documents(){
  await guardPage();redirect("/drive");}
