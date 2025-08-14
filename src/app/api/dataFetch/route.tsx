import fs from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';

export async function GET() {
    console.log("asd")
  const filePath = path.join(process.cwd(), 'Data/skill_graph.json'); // 假設檔案在專案根目錄的 data/ 資料夾
  const fileContent = await fs.readFile(filePath, 'utf-8');
  const parsedData = JSON.parse(fileContent);
  return NextResponse.json(parsedData);
}