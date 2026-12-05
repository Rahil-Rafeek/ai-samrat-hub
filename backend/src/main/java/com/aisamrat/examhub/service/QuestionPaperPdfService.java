package com.aisamrat.examhub.service;

import com.aisamrat.examhub.entity.Examination;
import com.aisamrat.examhub.entity.Question;
import com.aisamrat.examhub.enums.Difficulty;
import com.aisamrat.examhub.enums.ProctoringMode;
import com.aisamrat.examhub.repository.ExaminationRepository;
import com.aisamrat.examhub.repository.QuestionRepository;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class QuestionPaperPdfService {

    private static final Pattern QUESTION_START_PATTERN = Pattern.compile(
            "^(?:Q(?:uestion)?\\s*\\.?\\s*)?(\\d{1,3})\\s*[.):\\-]\\s+(.+)$",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern OPTION_PATTERN = Pattern.compile(
            "^\\(?([A-Da-d])\\)?\\s*[.):\\-]\\s*(.+)$"
    );
    private static final Pattern INLINE_ANSWER_PATTERN = Pattern.compile(
            "^(?:Ans(?:wer)?|Correct(?:\\s+Answer)?)\\s*[:\\-]?\\s*\\(?([A-Da-d])\\)?\\b.*$",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ANSWER_KEY_PAIR_PATTERN = Pattern.compile(
            "(?:Q(?:uestion)?\\s*\\.?\\s*)?(\\d{1,3})\\s*[.):\\-\\s]+\\(?([A-Da-d])\\)?\\b",
            Pattern.CASE_INSENSITIVE
    );

    private final QuestionRepository questionRepository;
    private final ExaminationRepository examinationRepository;
    private final SecureRandom secureRandom = new SecureRandom();

    public QuestionPaperPdfService(
            QuestionRepository questionRepository,
            ExaminationRepository examinationRepository
    ) {
        this.questionRepository = questionRepository;
        this.examinationRepository = examinationRepository;
    }

    private static class ParsedQuestion {
        int number;
        String text;
        String optionA;
        String optionB;
        String optionC;
        String optionD;
        String correctOption;
    }

    @Transactional
    public Map<String, Object> uploadAndGenerateFourSets(
            MultipartFile questionPdf,
            MultipartFile answerKeyFile,
            String answerKeyText,
            String subject,
            Integer durationMinutes,
            Double marksPerQuestion,
            Double passingPercentage
    ) throws IOException {
        if (questionPdf == null || questionPdf.isEmpty()) {
            throw new IllegalArgumentException("Question paper PDF file is required.");
        }
        String cleanSubject = (subject != null && !subject.isBlank()) ? subject.trim() : "Technical Assessment";
        int duration = (durationMinutes != null && durationMinutes > 0) ? durationMinutes : 60;
        double marks = (marksPerQuestion != null && marksPerQuestion > 0) ? marksPerQuestion : 2.0;
        double passing = (passingPercentage != null && passingPercentage > 0) ? passingPercentage : 60.0;

        String pdfText = extractPdfText(questionPdf.getBytes());
        List<ParsedQuestion> parsedQuestions = parseQuestionsFromText(pdfText);
        if (parsedQuestions.isEmpty()) {
            throw new IllegalArgumentException(
                    "Could not detect any numbered MCQs with options A-D in the uploaded PDF. " +
                    "Please format questions as '1. Question...' followed by 'A) ... B) ... C) ... D) ...'."
            );
        }

        // Parse answer key from uploaded file and/or text input
        String combinedAnswerText = "";
        if (answerKeyFile != null && !answerKeyFile.isEmpty()) {
            String filename = answerKeyFile.getOriginalFilename() != null
                    ? answerKeyFile.getOriginalFilename().toLowerCase()
                    : "";
            if (filename.endsWith(".pdf")) {
                combinedAnswerText += "\n" + extractPdfText(answerKeyFile.getBytes());
            } else {
                combinedAnswerText += "\n" + new String(answerKeyFile.getBytes(), StandardCharsets.UTF_8);
            }
        }
        if (answerKeyText != null && !answerKeyText.isBlank()) {
            combinedAnswerText += "\n" + answerKeyText;
        }

        Map<Integer, String> answerMap = parseAnswerKey(combinedAnswerText, parsedQuestions.size());

        // Apply answer key (uploaded key overrides inline answer; default to "A" only if none provided)
        int matchedAnswers = 0;
        for (int i = 0; i < parsedQuestions.size(); i++) {
            ParsedQuestion pq = parsedQuestions.get(i);
            String ans = answerMap.getOrDefault(pq.number, answerMap.get(i + 1));
            if (ans != null) {
                pq.correctOption = ans;
                matchedAnswers++;
            } else if (pq.correctOption != null) {
                matchedAnswers++;
            } else {
                pq.correctOption = "A";
            }
        }

        // Generate 4 randomized sets: A, B, C, D
        List<String> setNames = List.of("A", "B", "C", "D");
        String batchId = String.valueOf(System.currentTimeMillis() % 100000);
        String subjectSlug = cleanSubject.toUpperCase().replaceAll("[^A-Z0-9]+", "_");

        int totalSaved = 0;
        for (String setName : setNames) {
            List<ParsedQuestion> shuffled = new ArrayList<>(parsedQuestions);
            Collections.shuffle(shuffled, secureRandom);

            int idx = 1;
            for (ParsedQuestion pq : shuffled) {
                Question q = new Question();
                q.setQuestionCode(subjectSlug + "_" + batchId + "_S" + setName + "_Q" + (idx++));
                q.setSubject(cleanSubject);
                q.setSetName(setName);
                q.setDifficulty(Difficulty.INTERMEDIATE);
                q.setTopic(cleanSubject);
                q.setQuestionText(pq.text);
                q.setOptionA(pq.optionA);
                q.setOptionB(pq.optionB);
                q.setOptionC(pq.optionC);
                q.setOptionD(pq.optionD);
                q.setCorrectOption(pq.correctOption);
                q.setExplanation("Official answer key: Option " + pq.correctOption);
                q.setMarks(marks);
                q.setApproved(true);
                questionRepository.save(q);
                totalSaved++;
            }
        }

        // Create or update active Examination for this subject
        String examCode = subjectSlug + "_EXAM";
        Examination exam = examinationRepository.findByCode(examCode).orElseGet(Examination::new);
        exam.setTitle(cleanSubject + " Assessment");
        exam.setCode(examCode);
        exam.setSubject(cleanSubject);
        exam.setSetName("RANDOM");
        exam.setDurationMinutes(duration);
        exam.setTotalQuestions(parsedQuestions.size());
        exam.setMarksPerQuestion(marks);
        exam.setTotalMarks(parsedQuestions.size() * marks);
        exam.setPassingPercentage(passing);
        exam.setProctoringMode(ProctoringMode.CALIBRATED);
        exam.setTabSwitchLimit(3);
        exam.setFullscreenExitLimit(3);
        exam.setActive(true);
        exam.setInstructions("Read each question carefully and select the best option. Questions are randomly assigned from Sets A, B, C, or D.");
        examinationRepository.save(exam);

        return Map.of(
                "message", "Question paper uploaded and randomly arranged into 4 sets (A, B, C, D).",
                "subject", cleanSubject,
                "questionsParsed", parsedQuestions.size(),
                "matchedAnswers", matchedAnswers,
                "setsGenerated", setNames,
                "totalQuestionsSaved", totalSaved,
                "examCode", examCode
        );
    }

    private String extractPdfText(byte[] bytes) throws IOException {
        try (PDDocument document = Loader.loadPDF(bytes)) {
            PDFTextStripper stripper = new PDFTextStripper();
            return stripper.getText(document);
        }
    }

    private List<ParsedQuestion> parseQuestionsFromText(String text) {
        List<ParsedQuestion> result = new ArrayList<>();
        if (text == null || text.isBlank()) return result;

        String[] lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n");
        ParsedQuestion current = null;
        String activeOption = null;

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty()) continue;

            Matcher ansMatcher = INLINE_ANSWER_PATTERN.matcher(line);
            if (ansMatcher.matches() && current != null) {
                current.correctOption = ansMatcher.group(1).toUpperCase();
                activeOption = null;
                continue;
            }

            Matcher optMatcher = OPTION_PATTERN.matcher(line);
            if (optMatcher.matches() && current != null) {
                String letter = optMatcher.group(1).toUpperCase();
                String val = optMatcher.group(2).trim();
                switch (letter) {
                    case "A" -> { current.optionA = val; activeOption = "A"; }
                    case "B" -> { current.optionB = val; activeOption = "B"; }
                    case "C" -> { current.optionC = val; activeOption = "C"; }
                    case "D" -> { current.optionD = val; activeOption = "D"; }
                }
                continue;
            }

            Matcher qMatcher = QUESTION_START_PATTERN.matcher(line);
            if (qMatcher.matches()) {
                if (isValidQuestion(current)) {
                    result.add(current);
                }
                current = new ParsedQuestion();
                current.number = Integer.parseInt(qMatcher.group(1));
                current.text = qMatcher.group(2).trim();
                activeOption = null;
                continue;
            }

            // Continuation line for question text or active option
            if (current != null) {
                if (activeOption == null) {
                    current.text = (current.text + " " + line).trim();
                } else {
                    switch (activeOption) {
                        case "A" -> current.optionA = (current.optionA + " " + line).trim();
                        case "B" -> current.optionB = (current.optionB + " " + line).trim();
                        case "C" -> current.optionC = (current.optionC + " " + line).trim();
                        case "D" -> current.optionD = (current.optionD + " " + line).trim();
                    }
                }
            }
        }

        if (isValidQuestion(current)) {
            result.add(current);
        }
        return result;
    }

    private boolean isValidQuestion(ParsedQuestion q) {
        return q != null
                && q.text != null && !q.text.isBlank()
                && q.optionA != null && !q.optionA.isBlank()
                && q.optionB != null && !q.optionB.isBlank()
                && q.optionC != null && !q.optionC.isBlank()
                && q.optionD != null && !q.optionD.isBlank();
    }

    private Map<Integer, String> parseAnswerKey(String text, int totalQuestions) {
        Map<Integer, String> map = new HashMap<>();
        if (text == null || text.isBlank()) return map;

        Matcher pairMatcher = ANSWER_KEY_PAIR_PATTERN.matcher(text);
        while (pairMatcher.find()) {
            int qNum = Integer.parseInt(pairMatcher.group(1));
            String ans = pairMatcher.group(2).toUpperCase();
            map.put(qNum, ans);
        }

        // Fallback: comma/space-separated sequence like "A, B, C, D"
        if (map.isEmpty()) {
            String[] tokens = text.trim().split("[\\s,;]+");
            int idx = 1;
            for (String tok : tokens) {
                String clean = tok.replaceAll("[^A-Da-d]", "").toUpperCase();
                if (clean.length() == 1 && idx <= totalQuestions) {
                    map.put(idx++, clean);
                }
            }
        }
        return map;
    }
}
