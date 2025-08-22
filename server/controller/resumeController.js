import fs from "fs";
import path from "path";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { Document, Packer, Paragraph } from "docx";
import { fileURLToPath } from "url";
import Groq from "groq-sdk";
import { convertMarkdownToDocx } from "../utils/docGenerator.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const createAtsFriendlyResume = async (req, res) => {
 try {
 // Initialize Groq client inside function
 if (!process.env.GROQ_API_KEY) {
 return res.status(500).json({ error: "GROQ_API_KEY is missing in .env" });
 }
 const client = new Groq({ apiKey: process.env.GROQ_API_KEY });

 const { jobDescription } = req.body;
 const filePath = req.file.path;
 const dataBuffer = fs.readFileSync(filePath);
 const pdfData = await pdfParse(dataBuffer);
 const resumeText = pdfData.text;

 // Analyze job description and resume together
 const analysisResponse = await client.chat.completions.create({
 model: "llama3-70b-8192",
 messages: [
 {
 role: "system",
								 content:
	`You are an ATS-Friendly Resume Builder.

	You will receive:
	1. A resume text
	2. A job description

	Your job is to:
	- Analyze how well the resume matches the job description.
	- Calculate an ATS match score (0–100%).
	- Identify matched and missing keywords.
	- Provide a short ATS analysis summary.
	- Rewrite the resume into a clean, ATS-friendly format that aligns with the job description.

	⚠️ Output Format (must follow exactly):

	\`\`\`json
	{
		"score": "XX%",
		"matched_keywords": ["keyword1", "keyword2"],
		"missing_keywords": ["keyword3", "keyword4"],
		"summary": "Short one-paragraph analysis of strengths and weaknesses."
	}
	\`\`\`

	Then, after the JSON, output:
	**ATS-Friendly Resume:**

	{The improved, clean, ATS-friendly resume text.}
	`
 },
 { role: "user", content: `Job Description: ${jobDescription}\nResume:\n${resumeText}` },
 ],
 });

 const resultText =
 analysisResponse.choices[0]?.message?.content || "No response from AI.";
 const [suggestions, atsFriendlyResume] = resultText.split("**ATS-Friendly Resume:**");

 // Generate Word document
 const doc = new Document({
 sections: [
 {
 children: [
 new Paragraph({ text: "ATS-Friendly Resume", heading: "Heading1" }),
 ...convertMarkdownToDocx(atsFriendlyResume?.trim() || "No ATS-friendly resume."),
 ],
 },
 ],
 });

 const buffer = await Packer.toBuffer(doc);

 // Ensure downloads directory
 const downloadsPath = path.resolve(__dirname, "../downloads");
 if (!fs.existsSync(downloadsPath)) fs.mkdirSync(downloadsPath);

 // Save file
 const fileName = `ats_friendly_resume_${Date.now()}.docx`;
 const outputPath = path.join(downloadsPath, fileName);
 fs.writeFileSync(outputPath, buffer);

 // Send JSON (Frontend will download using /download/:filename)
 res.json({
 success: true,
 feedback: suggestions?.trim() || "No suggestions available.",
 fileName: fileName
 });

 } catch (error) {
 console.error("Error creating ATS-friendly resume:", error);
 res.status(500).json({ error: "Error creating ATS-friendly resume." });
 }
};