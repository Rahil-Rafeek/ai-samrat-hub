package com.aisamrat.examhub.service;

import com.aisamrat.examhub.dto.CreatePseudocodeExamRequest;
import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.entity.Examination;
import com.aisamrat.examhub.entity.Question;
import com.aisamrat.examhub.enums.Difficulty;
import com.aisamrat.examhub.enums.ProctoringMode;
import com.aisamrat.examhub.repository.ExaminationRepository;
import com.aisamrat.examhub.repository.EmployeeRepository;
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
    private final EmployeeRepository employeeRepository;
    private final SecureRandom secureRandom = new SecureRandom();

    public QuestionPaperPdfService(
            QuestionRepository questionRepository,
            ExaminationRepository examinationRepository,
            EmployeeRepository employeeRepository
    ) {
        this.questionRepository = questionRepository;
        this.examinationRepository = examinationRepository;
        this.employeeRepository = employeeRepository;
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
            Double passingPercentage,
            String batch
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
                q.setQuestionType("MCQ");
                q.setSource("PDF_UPLOAD");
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
        exam.setTabSwitchLimit(5);
        exam.setFullscreenExitLimit(5);
        exam.setActive(false);
        exam.setActiveBatchIds("");
        exam.setExamType("MCQ");
        exam.setInstructions("Read each question carefully and select the best option. Questions are randomly assigned from Sets A, B, C, or D.");
        exam = examinationRepository.save(exam);
        assignExamToBatch(exam.getId(), batch);

        return Map.of(
                "message", "Question paper uploaded and randomly arranged into 4 sets (A, B, C, D).",
                "subject", cleanSubject,
                "questionsParsed", parsedQuestions.size(),
                "matchedAnswers", matchedAnswers,
                "setsGenerated", setNames,
                "totalQuestionsSaved", totalSaved,
                "examCode", examCode,
                "assignedBatch", normalizeBatch(batch)
        );
    }

    private void assignExamToBatch(Long examId, String rawBatch) {
        String batch = normalizeBatch(rawBatch);
        if ("NONE".equals(batch)) {
            return;
        }
        for (Employee employee : employeeRepository.findAll()) {
            String employeeBatch = isGroupTwo(employee) ? "GROUP_2" : "GROUP_1";
            boolean selected = "ALL".equals(batch)
                    || "GROUP_1,GROUP_2".equals(batch)
                    || batch.equals(employeeBatch);
            if (!selected) {
                continue;
            }
            String current = employee.getAssignedExamIds();
            if (current != null && current.equalsIgnoreCase("ALL")) {
                continue;
            }
            Set<Long> assignedIds = new LinkedHashSet<>();
            if (current != null && !current.isBlank() && !current.equalsIgnoreCase("NONE")) {
                for (String value : current.split(",")) {
                    try {
                        assignedIds.add(Long.parseLong(value.trim()));
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
            assignedIds.add(examId);
            employee.setAssignedExamIds(assignedIds.stream()
                    .map(String::valueOf)
                    .collect(java.util.stream.Collectors.joining(",")));
        }
        employeeRepository.saveAll(employeeRepository.findAll());
    }

    private String normalizeBatch(String rawBatch) {
        String batch = rawBatch == null ? "NONE" : rawBatch.trim().toUpperCase(Locale.ROOT);
        return Set.of("ALL", "GROUP_1", "GROUP_2", "GROUP_1,GROUP_2", "NONE").contains(batch)
                ? batch
                : "NONE";
    }

    private boolean isGroupTwo(Employee employee) {
        String groupText = ((employee.getDepartment() == null ? "" : employee.getDepartment()) + " "
                + (employee.getDesignation() == null ? "" : employee.getDesignation()));
        return groupText.matches("(?i).*\\b(vvit|bmsit)\\b.*");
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

    @Transactional
    public Map<String, Object> createPseudocodeExam(CreatePseudocodeExamRequest req) {
        if (req == null || req.questions() == null || req.questions().isEmpty()) {
            throw new IllegalArgumentException("At least one pseudocode question is required.");
        }

        String rawTitle = (req.title() != null && !req.title().isBlank()) ? req.title().trim() : "Pseudocode Assessment";
        String cleanSubject = (req.subject() != null && !req.subject().isBlank()) ? req.subject().trim() : rawTitle;

        // Avoid mixing MCQ and Pseudocode questions under the exact same subject
        List<Question> existingSubjectQuestions = questionRepository.findBySubject(cleanSubject);
        boolean hasMcqCollision = existingSubjectQuestions.stream()
                .anyMatch(q -> !"PSEUDOCODE".equalsIgnoreCase(q.getQuestionType()));
        if (hasMcqCollision) {
            cleanSubject = cleanSubject + " (Pseudocode)";
        }

        String batchId = String.valueOf(System.currentTimeMillis() % 100000);
        String subjectSlug = cleanSubject.toUpperCase().replaceAll("[^A-Z0-9]+", "_");

        double totalMarks = 0.0;
        int idx = 1;
        List<Question> savedQuestions = new ArrayList<>();

        for (CreatePseudocodeExamRequest.PseudocodeQuestionInput input : req.questions()) {
            if (input.questionText() == null || input.questionText().isBlank()) {
                continue;
            }
            double qMarks = (input.marks() != null && input.marks() > 0) ? input.marks() : 10.0;
            totalMarks += qMarks;

            Question q = new Question();
            q.setQuestionCode("PSEUDO_" + subjectSlug + "_" + batchId + "_Q" + (idx++));
            q.setSubject(cleanSubject);
            q.setSetName("A");
            q.setDifficulty(input.difficulty() != null ? input.difficulty() : Difficulty.INTERMEDIATE);
            q.setTopic((input.topic() != null && !input.topic().isBlank()) ? input.topic().trim() : "Pseudocode Logic");
            q.setQuestionText(input.questionText().trim());
            q.setOptionA(input.starterTemplate() != null ? input.starterTemplate() : "");
            q.setOptionB("");
            q.setOptionC("");
            q.setOptionD("");
            q.setCorrectOption("-");
            q.setExplanation(input.referenceSolution() != null ? input.referenceSolution().trim() : "");
            q.setMarks(qMarks);
            q.setQuestionType("PSEUDOCODE");
            q.setApproved(true);
            savedQuestions.add(questionRepository.save(q));
        }

        if (savedQuestions.isEmpty()) {
            throw new IllegalArgumentException("No valid pseudocode questions were provided.");
        }

        int duration = (req.durationMinutes() != null && req.durationMinutes() > 0) ? req.durationMinutes() : 45;
        double passing = (req.passingPercentage() != null && req.passingPercentage() > 0) ? req.passingPercentage() : 60.0;
        String examCode = subjectSlug + "_PSEUDO_" + batchId;

        Examination exam = new Examination();
        exam.setTitle(rawTitle);
        exam.setCode(examCode);
        exam.setSubject(cleanSubject);
        exam.setSetName("A");
        exam.setDurationMinutes(duration);
        exam.setTotalQuestions(savedQuestions.size());
        exam.setMarksPerQuestion(totalMarks / savedQuestions.size());
        exam.setTotalMarks(totalMarks);
        exam.setPassingPercentage(passing);
        exam.setProctoringMode(req.proctoringMode() != null ? req.proctoringMode() : ProctoringMode.CALIBRATED);
        exam.setTabSwitchLimit(5);
        exam.setFullscreenExitLimit(5);
        exam.setActive(true);
        exam.setExamType("PSEUDOCODE");
        exam.setInstructions((req.instructions() != null && !req.instructions().isBlank())
                ? req.instructions().trim()
                : "Write clear, step-by-step pseudocode for each problem statement. Your submission will be reviewed and graded by an Administrator.");
        exam = examinationRepository.save(exam);

        return Map.of(
                "message", "Pseudocode test published to Examination Dashboard successfully.",
                "examinationId", exam.getId(),
                "examCode", exam.getCode(),
                "title", exam.getTitle(),
                "subject", exam.getSubject(),
                "totalQuestions", savedQuestions.size(),
                "totalMarks", totalMarks
        );
    }

    public List<Map<String, Object>> parsePseudocodeQuestionsFromFile(MultipartFile file, MultipartFile answerKeyFile) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Please select a .pdf, .txt, or .md question paper file.");
        }
        String rawText = readUploadedText(file);
        Map<Integer, String> answerMap = new LinkedHashMap<>();
        if (answerKeyFile != null && !answerKeyFile.isEmpty()) {
            answerMap = parsePseudocodeAnswersByNumber(readUploadedText(answerKeyFile));
        }

        List<Map<String, Object>> extracted = new ArrayList<>();
        String[] blocks = rawText.split("(?m)^\\s*---\\s*$");

        if (blocks.length > 1) {
            int idx = 1;
            for (String block : blocks) {
                String trimmed = block.trim();
                if (!trimmed.isEmpty()) {
                    String ref = answerMap.getOrDefault(idx, "");
                    extracted.add(buildPseudoDraft(trimmed, "Pseudocode Logic", "INTERMEDIATE", 10.0, ref));
                    idx++;
                }
            }
            return extracted;
        }

        Pattern pseudoStart = Pattern.compile(
                "^(?:Q(?:uestion)?\\s*\\.?\\s*|Problem\\s+)?(\\d{1,3})\\s*[.):\\-]\\s+(.+)$",
                Pattern.CASE_INSENSITIVE
        );
        Pattern sectionHeader = Pattern.compile("^(?:Section\\s+\\d+.*|.*-\\s*(?:Basic|Medium|Hard)\\s+Level.*)$", Pattern.CASE_INSENSITIVE);
        Pattern metaTag = Pattern.compile("^\\[(Topic|Difficulty|Marks)\\s*:\\s*([^\\]]+)\\]$", Pattern.CASE_INSENSITIVE);

        String activeTopic = "Pseudocode Logic";
        String activeDifficulty = "INTERMEDIATE";
        double activeMarks = 10.0;

        Integer currentNum = null;
        String currentTopic = activeTopic;
        String currentDifficulty = activeDifficulty;
        double currentMarks = activeMarks;
        StringBuilder current = new StringBuilder();

        for (String rawLine : rawText.split("\\r?\\n")) {
            String line = rawLine.trim();
            if (line.isEmpty()) continue;

            if (sectionHeader.matcher(line).matches()) {
                String lower = line.toLowerCase();
                if (lower.contains("basic")) {
                    activeDifficulty = "EASY";
                    activeMarks = 5.0;
                } else if (lower.contains("medium")) {
                    activeDifficulty = "INTERMEDIATE";
                    activeMarks = 10.0;
                } else if (lower.contains("hard")) {
                    activeDifficulty = "HARD";
                    activeMarks = 15.0;
                }
                if (lower.contains("python")) activeTopic = "Python Pseudocode";
                else if (lower.contains("java")) activeTopic = "Java Pseudocode";
                else if (lower.contains("ai") || lower.contains("ml")) activeTopic = "AI / ML Pseudocode";
                continue;
            }

            Matcher metaMatcher = metaTag.matcher(line);
            if (metaMatcher.matches() && current.length() > 0) {
                String key = metaMatcher.group(1).toLowerCase();
                String val = metaMatcher.group(2).trim();
                if (key.equals("topic")) currentTopic = val;
                else if (key.equals("difficulty")) {
                    String d = val.toUpperCase();
                    if (d.equals("BASIC") || d.equals("EASY")) currentDifficulty = "EASY";
                    else if (d.equals("HARD")) currentDifficulty = "HARD";
                    else currentDifficulty = "INTERMEDIATE";
                } else if (key.equals("marks")) {
                    try { currentMarks = Double.parseDouble(val); } catch (NumberFormatException ignored) {}
                }
                continue;
            }

            Matcher m = pseudoStart.matcher(line);
            if (m.matches()) {
                if (current.length() > 0 && currentNum != null) {
                    String ref = answerMap.getOrDefault(currentNum, answerMap.getOrDefault(extracted.size() + 1, ""));
                    extracted.add(buildPseudoDraft(current.toString().trim(), currentTopic, currentDifficulty, currentMarks, ref));
                    current.setLength(0);
                }
                currentNum = Integer.parseInt(m.group(1));
                currentTopic = activeTopic;
                currentDifficulty = activeDifficulty;
                currentMarks = activeMarks;
                current.append(m.group(2).trim());
            } else if (currentNum != null) {
                if (current.length() > 0) current.append("\n");
                current.append(line);
            }
        }
        if (current.length() > 0 && currentNum != null) {
            String ref = answerMap.getOrDefault(currentNum, answerMap.getOrDefault(extracted.size() + 1, ""));
            extracted.add(buildPseudoDraft(current.toString().trim(), currentTopic, currentDifficulty, currentMarks, ref));
        }

        if (extracted.isEmpty() && !rawText.isBlank()) {
            extracted.add(buildPseudoDraft(rawText.trim(), activeTopic, activeDifficulty, activeMarks, answerMap.getOrDefault(1, "")));
        }
        return extracted;
    }

    private String readUploadedText(MultipartFile file) throws IOException {
        String filename = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase() : "";
        return filename.endsWith(".pdf")
                ? extractPdfText(file.getBytes())
                : new String(file.getBytes(), StandardCharsets.UTF_8);
    }

    private Map<Integer, String> parsePseudocodeAnswersByNumber(String rawText) {
        Map<Integer, String> answers = new LinkedHashMap<>();
        Pattern ansStart = Pattern.compile(
                "^(?:Q(?:uestion)?\\s*\\.?\\s*|Ans(?:wer)?\\s*\\.?\\s*|Problem\\s+)?(\\d{1,3})\\s*[.):\\-]\\s*(.*)$",
                Pattern.CASE_INSENSITIVE
        );
        Pattern sectionHeader = Pattern.compile("^(?:Section\\s+\\d+.*|.*-\\s*(?:Basic|Medium|Hard)\\s+Level.*|.*Answer\\s+Key.*)$", Pattern.CASE_INSENSITIVE);
        Integer currentNum = null;
        StringBuilder sb = new StringBuilder();
        for (String rawLine : rawText.split("\\r?\\n")) {
            String trimmed = rawLine.trim();
            if (sectionHeader.matcher(trimmed).matches()) {
                continue;
            }
            Matcher m = ansStart.matcher(trimmed);
            if (m.matches()) {
                if (currentNum != null && sb.length() > 0) {
                    answers.put(currentNum, sb.toString().trim());
                    sb.setLength(0);
                }
                currentNum = Integer.parseInt(m.group(1));
                String rest = m.group(2).trim();
                if (!rest.isEmpty()) sb.append(rest);
            } else if (currentNum != null) {
                if (sb.length() > 0) sb.append("\n");
                sb.append(rawLine.stripTrailing());
            }
        }
        if (currentNum != null && sb.length() > 0) {
            answers.put(currentNum, sb.toString().trim());
        }
        return answers;
    }

    private Map<String, Object> buildPseudoDraft(String text, String topic, String difficulty, double marks, String ref) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("questionText", text);
        map.put("topic", topic);
        map.put("difficulty", difficulty);
        map.put("marks", marks);
        map.put("starterTemplate", "");
        map.put("referenceSolution", ref != null ? ref : "");
        return map;
    }
}
