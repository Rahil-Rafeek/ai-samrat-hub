package com.aisamrat.examhub.service;

import com.aisamrat.examhub.dto.CodeExecutionRequest;
import com.aisamrat.examhub.dto.CodeExecutionResponse;
import com.aisamrat.examhub.entity.CodingProblemEntity;
import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.repository.CodingProblemRepository;
import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.UserRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

@Service
public class CodeExecutionService {

    private static final Logger log = LoggerFactory.getLogger(CodeExecutionService.class);
    private static final long EXEC_TIMEOUT_SECONDS = 5L;
    private static final String TC_MARKER = "___AISAMRAT_TC___";

    public record CodingProblem(
            String id,
            String title,
            String difficulty,
            String category,
            String description,
            String inputFormat,
            String outputFormat,
            List<String> constraints,
            Map<String, String> starterCode,
            List<ProblemTestCase> testCases
    ) {}

    public record ProblemTestCase(
            String name,
            String input,
            String expectedOutput,
            boolean isHidden
    ) {}

    public record CodingSubmissionRecord(
            String id,
            String problemId,
            String problemTitle,
            String language,
            String verdict,
            int passedTestCases,
            int totalTestCases,
            long executionTimeMs,
            String code,
            String submittedAt
    ) {}

    private final Map<String, CodingProblem> problemCatalog = new LinkedHashMap<>();
    private final Map<String, List<CodingSubmissionRecord>> submissionHistory = new ConcurrentHashMap<>();
    private CodingProblemRepository codingProblemRepository;
    private EmployeeRepository employeeRepository;
    private UserRepository userRepository;
    private ObjectMapper objectMapper = new ObjectMapper();

    public CodeExecutionService() {
        initProblemCatalog();
    }

    @Autowired
    public CodeExecutionService(
            CodingProblemRepository codingProblemRepository,
            EmployeeRepository employeeRepository,
            UserRepository userRepository,
            ObjectMapper objectMapper) {
        this.codingProblemRepository = codingProblemRepository;
        this.employeeRepository = employeeRepository;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
        initProblemCatalog();
    }

    private void initProblemCatalog() {
        // 1. [BASIC 1] Two Sum (LeetCode #1)
        problemCatalog.put("two-sum", new CodingProblem(
                "two-sum",
                "Two Sum Index Identifier",
                "BEGINNER",
                "Arrays & Hash Maps",
                "Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target. You may assume that each input has exactly one solution, and you may not use the same element twice.",
                "Array nums and integer target, e.g. [2,7,11,15], 9",
                "Indices formatted as [index1, index2]",
                List.of("2 <= nums.length <= 10^4", "-10^9 <= nums[i] <= 10^9", "Target Time Complexity: O(n)"),
                Map.of(
                        "JAVA",
                        "import java.util.*;\n\npublic class Solution {\n    public static int[] twoSum(int[] nums, int target) {\n        // Write your O(n) solution here\n        return new int[0];\n    }\n}",
                        "PYTHON",
                        "def two_sum(nums, target):\n    # Write your O(n) solution here\n    return []\n",
                        "C",
                        "#include <stdlib.h>\n\n// Return malloc'd array of 2 ints and set *returnSize = 2\nint* twoSum(int* nums, int numsSize, int target, int* returnSize) {\n    *returnSize = 2;\n    int* res = (int*)malloc(2 * sizeof(int));\n    res[0] = 0; res[1] = 0;\n    return res;\n}\n",
                        "CPP",
                        "#include <vector>\n#include <unordered_map>\nusing namespace std;\n\nclass Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums, int target) {\n        // Write your O(n) solution here\n        return {};\n    }\n};\n",
                        "JAVASCRIPT",
                        "function twoSum(nums, target) {\n    // Write your O(n) solution here\n    return [];\n}\n"
                ),
                List.of(
                        new ProblemTestCase("Example 1", "[2,7,11,15], 9", "[0, 1]", false),
                        new ProblemTestCase("Example 2", "[3,2,4], 6", "[1, 2]", false),
                        new ProblemTestCase("Hidden Test 1", "[3,3], 6", "[0, 1]", true),
                        new ProblemTestCase("Hidden Test 2", "[1,5,8,13,19], 20", "[0, 4]", true)
                )
        ));

        // 2. [BASIC 2] Valid Palindrome (LeetCode #125)
        problemCatalog.put("palindrome-check", new CodingProblem(
                "palindrome-check",
                "Valid Palindrome Verification",
                "BEGINNER",
                "Strings & Two Pointers",
                "A phrase is a palindrome if, after converting all uppercase letters into lowercase letters and removing all non-alphanumeric characters, it reads the same forward and backward.",
                "A single string s, e.g. \"A man, a plan, a canal: Panama\"",
                "Boolean: true or false",
                List.of("1 <= s.length <= 2 * 10^5", "s consists only of printable ASCII characters", "Target Space Complexity: O(1)"),
                Map.of(
                        "JAVA",
                        "public class Solution {\n    public static boolean isPalindrome(String s) {\n        // Write your two-pointer solution here\n        return false;\n    }\n}",
                        "PYTHON",
                        "def is_palindrome(s: str) -> bool:\n    # Write your solution here\n    return False\n",
                        "C",
                        "#include <stdbool.h>\n#include <ctype.h>\n#include <string.h>\n\nbool isPalindrome(const char* s) {\n    // Write your two-pointer solution here\n    return false;\n}\n",
                        "CPP",
                        "#include <string>\n#include <cctype>\nusing namespace std;\n\nclass Solution {\npublic:\n    bool isPalindrome(string s) {\n        // Write your two-pointer solution here\n        return false;\n    }\n};\n",
                        "JAVASCRIPT",
                        "function isPalindrome(s) {\n    return false;\n}\n"
                ),
                List.of(
                        new ProblemTestCase("Example 1", "\"A man, a plan, a canal: Panama\"", "true", false),
                        new ProblemTestCase("Example 2", "\"race a car\"", "false", false),
                        new ProblemTestCase("Hidden Test 1", "\" \"", "true", true),
                        new ProblemTestCase("Hidden Test 2", "\"0P\"", "false", true)
                )
        ));

        // 3. [INTERMEDIATE 1] Valid Parentheses (LeetCode #20)
        problemCatalog.put("valid-parentheses", new CodingProblem(
                "valid-parentheses",
                "Valid Parentheses Balancer",
                "INTERMEDIATE",
                "Stacks & Strings",
                "Given a string s containing just the characters '(', ')', '{', '}', '[' and ']', determine if the input string is valid. Open brackets must be closed by the same type of brackets in the correct order.",
                "String s containing bracket characters, e.g. \"()[]{}\"",
                "Boolean: true or false",
                List.of("1 <= s.length <= 10^4", "s consists of parentheses only '()[]{}'", "Target Time Complexity: O(n)"),
                Map.of(
                        "JAVA",
                        "import java.util.*;\n\npublic class Solution {\n    public static boolean isValid(String s) {\n        // Write your stack-based solution here\n        return false;\n    }\n}",
                        "PYTHON",
                        "def is_valid(s: str) -> bool:\n    # Write your stack-based solution here\n    return False\n",
                        "C",
                        "#include <stdbool.h>\n#include <string.h>\n\nbool isValid(const char* s) {\n    // Write your stack-based solution here\n    return false;\n}\n",
                        "CPP",
                        "#include <string>\n#include <stack>\nusing namespace std;\n\nclass Solution {\npublic:\n    bool isValid(string s) {\n        // Write your stack-based solution here\n        return false;\n    }\n};\n",
                        "JAVASCRIPT",
                        "function isValid(s) {\n    return false;\n}\n"
                ),
                List.of(
                        new ProblemTestCase("Example 1", "\"()[]{}\"", "true", false),
                        new ProblemTestCase("Example 2", "\"(]\"", "false", false),
                        new ProblemTestCase("Hidden Test 1", "\"([)]\"", "false", true),
                        new ProblemTestCase("Hidden Test 2", "\"{[]}\"", "true", true)
                )
        ));

        // 4. [INTERMEDIATE 2] Maximum Subarray Sum (LeetCode #53)
        problemCatalog.put("max-subarray", new CodingProblem(
                "max-subarray",
                "Maximum Subarray Sum (Kadane)",
                "INTERMEDIATE",
                "Dynamic Programming",
                "Given an integer array nums, find the contiguous subarray (containing at least one number) which has the largest sum and return its sum.",
                "Integer array nums, e.g. [-2,1,-3,4,-1,2,1,-5,4]",
                "Maximum contiguous subarray sum",
                List.of("1 <= nums.length <= 10^5", "-10^4 <= nums[i] <= 10^4", "Target Time Complexity: O(n)"),
                Map.of(
                        "JAVA",
                        "public class Solution {\n    public static int maxSubArray(int[] nums) {\n        // Write your Kadane's Algorithm solution here\n        return 0;\n    }\n}",
                        "PYTHON",
                        "def max_sub_array(nums):\n    # Write your Kadane's Algorithm solution here\n    return 0\n",
                        "C",
                        "int maxSubArray(int* nums, int numsSize) {\n    // Write your Kadane's Algorithm solution here\n    return 0;\n}\n",
                        "CPP",
                        "#include <vector>\n#include <algorithm>\nusing namespace std;\n\nclass Solution {\npublic:\n    int maxSubArray(vector<int>& nums) {\n        // Write your Kadane's Algorithm solution here\n        return 0;\n    }\n};\n",
                        "JAVASCRIPT",
                        "function maxSubArray(nums) {\n    return 0;\n}\n"
                ),
                List.of(
                        new ProblemTestCase("Example 1", "[-2,1,-3,4,-1,2,1,-5,4]", "6", false),
                        new ProblemTestCase("Example 2", "[1]", "1", false),
                        new ProblemTestCase("Hidden Test 1", "[5,4,-1,7,8]", "23", true),
                        new ProblemTestCase("Hidden Test 2", "[-3,-1,-2]", "-1", true)
                )
        ));

        // 5. [HARD 1] Trapping Rain Water (LeetCode #42)
        problemCatalog.put("trapping-rain-water", new CodingProblem(
                "trapping-rain-water",
                "Trapping Rain Water",
                "ADVANCED",
                "Two Pointers & Monotonic Stack",
                "Given n non-negative integers representing an elevation map where the width of each bar is 1, compute how much water it can trap after raining.",
                "Elevation array height, e.g. [0,1,0,2,1,0,1,3,2,1,2,1]",
                "Total units of trapped rain water",
                List.of("1 <= height.length <= 2 * 10^4", "0 <= height[i] <= 10^5", "Target Time Complexity: O(n), Space: O(1)"),
                Map.of(
                        "JAVA",
                        "public class Solution {\n    public static int trap(int[] height) {\n        // Write your O(n) two-pointer solution here\n        return 0;\n    }\n}",
                        "PYTHON",
                        "def trap(height):\n    # Write your O(n) two-pointer solution here\n    return 0\n",
                        "C",
                        "int trap(int* height, int heightSize) {\n    // Write your O(n) two-pointer solution here\n    return 0;\n}\n",
                        "CPP",
                        "#include <vector>\n#include <algorithm>\nusing namespace std;\n\nclass Solution {\npublic:\n    int trap(vector<int>& height) {\n        // Write your O(n) two-pointer solution here\n        return 0;\n    }\n};\n",
                        "JAVASCRIPT",
                        "function trap(height) {\n    return 0;\n}\n"
                ),
                List.of(
                        new ProblemTestCase("Example 1", "[0,1,0,2,1,0,1,3,2,1,2,1]", "6", false),
                        new ProblemTestCase("Example 2", "[4,2,0,3,2,5]", "9", false),
                        new ProblemTestCase("Hidden Test 1", "[3,0,2,0,4]", "7", true),
                        new ProblemTestCase("Hidden Test 2", "[1,2,3,4]", "0", true)
                )
        ));

        // 6. [HARD 2] Median of Two Sorted Arrays (LeetCode #4)
        problemCatalog.put("median-sorted-arrays", new CodingProblem(
                "median-sorted-arrays",
                "Median of Two Sorted Arrays",
                "ADVANCED",
                "Binary Search Partition",
                "Given two sorted arrays nums1 and nums2 of size m and n respectively, return the median of the two sorted arrays. Format result to 1 decimal place (e.g. 2.0 or 2.5). The overall run time complexity should be O(log(m+n)).",
                "Two sorted arrays separated by ';', e.g. [1,3]; [2]",
                "Median value formatted as decimal (e.g. 2.0, 2.5)",
                List.of("0 <= m, n <= 1000", "1 <= m + n <= 2000", "Target Time Complexity: O(log(min(m, n)))"),
                Map.of(
                        "JAVA",
                        "public class Solution {\n    public static double findMedianSortedArrays(int[] nums1, int[] nums2) {\n        // Write your O(log(min(m,n))) solution here\n        return 0.0;\n    }\n}",
                        "PYTHON",
                        "def find_median_sorted_arrays(nums1, nums2) -> float:\n    # Write your O(log(min(m,n))) solution here\n    return 0.0\n",
                        "C",
                        "double findMedianSortedArrays(int* nums1, int nums1Size, int* nums2, int nums2Size) {\n    // Write your O(log(min(m,n))) solution here\n    return 0.0;\n}\n",
                        "CPP",
                        "#include <vector>\n#include <algorithm>\nusing namespace std;\n\nclass Solution {\npublic:\n    double findMedianSortedArrays(vector<int>& nums1, vector<int>& nums2) {\n        // Write your O(log(min(m,n))) solution here\n        return 0.0;\n    }\n};\n",
                        "JAVASCRIPT",
                        "function findMedianSortedArrays(nums1, nums2) {\n    return 0.0;\n}\n"
                ),
                List.of(
                        new ProblemTestCase("Example 1", "[1,3]; [2]", "2.0", false),
                        new ProblemTestCase("Example 2", "[1,2]; [3,4]", "2.5", false),
                        new ProblemTestCase("Hidden Test 1", "[0,0]; [0,0]", "0.0", true),
                        new ProblemTestCase("Hidden Test 2", "[]; [1]", "1.0", true)
                )
        ));
    }

    public List<CodingProblem> getAllProblems() {
        return getProblemsForUser(null, true);
    }

    public List<CodingProblem> getProblemsForUser(String username, boolean isAdmin) {
        List<CodingProblem> list = new ArrayList<>();
        if (codingProblemRepository != null) {
            Long employeeId = resolveEmployeeId(username);
            for (CodingProblemEntity entity : codingProblemRepository.findByActiveTrueOrderByIdDesc()) {
                if (isAdmin || isAssignedToEmployee(entity.getAssignedEmployeeIds(), employeeId)) {
                    list.add(toCodingProblem(entity));
                }
            }
        }
        list.addAll(problemCatalog.values());
        return list;
    }

    public CodingProblem getProblem(String id) {
        if (id != null && codingProblemRepository != null) {
            Optional<CodingProblemEntity> custom = codingProblemRepository.findBySlug(id);
            if (custom.isPresent()) {
                return toCodingProblem(custom.get());
            }
        }
        return problemCatalog.get(id);
    }

    public List<Map<String, Object>> getAllCustomProblemsAdmin() {
        if (codingProblemRepository == null) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (CodingProblemEntity e : codingProblemRepository.findAllByOrderByIdDesc()) {
            CodingProblem p = toCodingProblem(e);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", e.getId());
            row.put("slug", e.getSlug());
            row.put("title", e.getTitle());
            row.put("difficulty", e.getDifficulty());
            row.put("category", e.getCategory());
            row.put("description", e.getDescription());
            row.put("inputFormat", e.getInputFormat());
            row.put("outputFormat", e.getOutputFormat());
            row.put("testCasesCount", p.testCases().size());
            row.put("testCases", p.testCases());
            row.put("assignedEmployeeIds", e.getAssignedEmployeeIds());
            row.put("active", e.isActive());
            row.put("createdAt", e.getCreatedAt().toString());
            out.add(row);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> createCustomProblem(Map<String, Object> payload) throws Exception {
        if (codingProblemRepository == null) {
            throw new IllegalStateException("Database repository unavailable.");
        }
        String title = payload.get("title") != null ? payload.get("title").toString().trim() : "";
        String description = payload.get("description") != null ? payload.get("description").toString().trim() : "";
        if (title.isEmpty() || description.isEmpty()) {
            throw new IllegalArgumentException("Problem title and description are required.");
        }

        List<Map<String, Object>> rawCases = payload.get("testCases") instanceof List<?> l
                ? (List<Map<String, Object>>) l
                : List.of();
        List<ProblemTestCase> testCases = new ArrayList<>();
        int idx = 1;
        for (Map<String, Object> tc : rawCases) {
            String expected = tc.get("expectedOutput") != null ? tc.get("expectedOutput").toString() : "";
            String input = tc.get("input") != null ? tc.get("input").toString() : "";
            if (expected.trim().isEmpty()) continue;
            String name = tc.get("name") != null && !tc.get("name").toString().isBlank()
                    ? tc.get("name").toString().trim()
                    : "Test Case " + idx;
            boolean hidden = Boolean.TRUE.equals(tc.get("isHidden"));
            testCases.add(new ProblemTestCase(name, input, expected, hidden));
            idx++;
        }
        if (testCases.isEmpty()) {
            throw new IllegalArgumentException("At least one test case with expected output is required.");
        }

        List<String> constraints = payload.get("constraints") instanceof List<?> cl
                ? cl.stream().filter(Objects::nonNull).map(Object::toString).filter(s -> !s.isBlank()).toList()
                : List.of("Standard I/O (stdin / stdout)", "Time Limit: 5 seconds");

        Map<String, String> starterCode = new LinkedHashMap<>();
        if (payload.get("starterCode") instanceof Map<?, ?> sm) {
            sm.forEach((k, v) -> {
                if (k != null && v != null) starterCode.put(k.toString().toUpperCase(), v.toString());
            });
        }
        starterCode.putIfAbsent("JAVA",
                "import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Read input from stdin and print expected output\n    }\n}");
        starterCode.putIfAbsent("PYTHON",
                "import sys\n\ndef solve():\n    data = sys.stdin.read().strip()\n    # Process data and print expected output\n\nif __name__ == '__main__':\n    solve()\n");
        starterCode.putIfAbsent("C",
                "#include <stdio.h>\n\nint main() {\n    // Read from stdin and print expected output\n    return 0;\n}\n");
        starterCode.putIfAbsent("CPP",
                "#include <iostream>\nusing namespace std;\n\nint main() {\n    // Read from cin and print expected output\n    return 0;\n}\n");
        starterCode.putIfAbsent("JAVASCRIPT",
                "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n// Process input and console.log expected output\n");

        String baseSlug = title.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        if (baseSlug.isEmpty()) baseSlug = "coding-problem";
        String slug = baseSlug + "-" + UUID.randomUUID().toString().substring(0, 6);

        CodingProblemEntity entity = new CodingProblemEntity();
        entity.setSlug(slug);
        entity.setTitle(title);
        entity.setDifficulty(payload.get("difficulty") != null ? payload.get("difficulty").toString().toUpperCase() : "BEGINNER");
        entity.setCategory(payload.get("category") != null && !payload.get("category").toString().isBlank()
                ? payload.get("category").toString().trim()
                : "Custom Coding");
        entity.setDescription(description);
        entity.setInputFormat(payload.get("inputFormat") != null ? payload.get("inputFormat").toString() : "Standard Input (stdin)");
        entity.setOutputFormat(payload.get("outputFormat") != null ? payload.get("outputFormat").toString() : "Standard Output (stdout)");
        entity.setConstraintsJson(objectMapper.writeValueAsString(constraints));
        entity.setStarterCodeJson(objectMapper.writeValueAsString(starterCode));
        entity.setTestCasesJson(objectMapper.writeValueAsString(testCases));
        entity.setAssignedEmployeeIds(payload.get("assignedEmployeeIds") != null && !payload.get("assignedEmployeeIds").toString().isBlank()
                ? payload.get("assignedEmployeeIds").toString().trim()
                : "ALL");
        entity.setActive(true);
        entity = codingProblemRepository.save(entity);

        return Map.of(
                "success", true,
                "id", entity.getId(),
                "slug", entity.getSlug(),
                "title", entity.getTitle(),
                "testCasesCount", testCases.size(),
                "assignedEmployeeIds", entity.getAssignedEmployeeIds(),
                "message", "Coding question \"" + entity.getTitle() + "\" created with " + testCases.size() + " test case(s)."
        );
    }

    public Map<String, Object> updateCustomProblemAssignment(Long id, String assignedEmployeeIds) {
        CodingProblemEntity entity = codingProblemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Coding problem not found: " + id));
        entity.setAssignedEmployeeIds(assignedEmployeeIds != null && !assignedEmployeeIds.isBlank() ? assignedEmployeeIds.trim() : "ALL");
        codingProblemRepository.save(entity);
        return Map.of("success", true, "assignedEmployeeIds", entity.getAssignedEmployeeIds());
    }

    public void deleteCustomProblem(Long id) {
        codingProblemRepository.deleteById(id);
    }

    private Long resolveEmployeeId(String username) {
        if (username == null || userRepository == null || employeeRepository == null) return null;
        return userRepository.findByUsername(username)
                .flatMap(u -> employeeRepository.findByUserId(u.getId()))
                .map(Employee::getId)
                .orElse(null);
    }

    private boolean isAssignedToEmployee(String assignedIds, Long employeeId) {
        if (assignedIds == null || assignedIds.isBlank() || "ALL".equalsIgnoreCase(assignedIds)) return true;
        if ("NONE".equalsIgnoreCase(assignedIds) || employeeId == null) return false;
        String target = String.valueOf(employeeId);
        for (String part : assignedIds.split(",")) {
            if (part.trim().equals(target)) return true;
        }
        return false;
    }

    private CodingProblem toCodingProblem(CodingProblemEntity e) {
        List<String> constraints = List.of();
        Map<String, String> starterCode = Map.of();
        List<ProblemTestCase> testCases = List.of();
        try {
            if (e.getConstraintsJson() != null) {
                constraints = objectMapper.readValue(e.getConstraintsJson(), new TypeReference<>() {});
            }
            if (e.getStarterCodeJson() != null) {
                starterCode = objectMapper.readValue(e.getStarterCodeJson(), new TypeReference<>() {});
            }
            if (e.getTestCasesJson() != null) {
                testCases = objectMapper.readValue(e.getTestCasesJson(), new TypeReference<>() {});
            }
        } catch (Exception ex) {
            log.warn("Failed to parse custom coding problem JSON {}: {}", e.getId(), ex.getMessage());
        }
        return new CodingProblem(
                e.getSlug(),
                e.getTitle(),
                e.getDifficulty(),
                e.getCategory(),
                e.getDescription(),
                e.getInputFormat(),
                e.getOutputFormat(),
                constraints,
                starterCode,
                testCases
        );
    }

    public List<CodingSubmissionRecord> getSubmissions(String username, String problemId) {
        List<CodingSubmissionRecord> all = submissionHistory.getOrDefault(
                username != null ? username : "anonymous", List.of());
        if (problemId == null || problemId.isBlank()) {
            return all;
        }
        return all.stream().filter(s -> problemId.equals(s.problemId())).toList();
    }

    public CodeExecutionResponse executeCode(CodeExecutionRequest req) {
        return executeCode(req, "guest");
    }

    public CodeExecutionResponse executeCode(CodeExecutionRequest req, String username) {
        long overallStart = System.currentTimeMillis();
        String problemId = req.problemId() != null ? req.problemId() : "two-sum";
        boolean isCustomProblem = codingProblemRepository != null && codingProblemRepository.findBySlug(problemId).isPresent();
        CodingProblem problem = getProblem(problemId);
        if (problem == null) {
            problem = problemCatalog.get("two-sum");
        }
        String lang = req.language() != null ? req.language().toUpperCase() : "JAVA";
        if ("C++".equals(lang)) lang = "CPP";
        String mode = req.mode() != null ? req.mode().toUpperCase() : "RUN";
        String userCode = req.code();

        if (userCode == null || userCode.trim().isEmpty()) {
            return new CodeExecutionResponse(
                    "ERROR", "", "Source code cannot be empty.", 0,
                    problem.testCases().size(), 0, List.of(), "Execution aborted: No code provided."
            );
        }

        List<ProblemTestCase> casesToRun;
        boolean hasCustomInput = "RUN".equals(mode) && req.customInput() != null && !req.customInput().isBlank();
        if (hasCustomInput) {
            casesToRun = List.of(new ProblemTestCase("Custom Input", req.customInput().trim(), "(Custom Run)", false));
        } else if ("SUBMIT".equals(mode)) {
            casesToRun = problem.testCases();
        } else {
            casesToRun = problem.testCases().stream().filter(tc -> !tc.isHidden()).toList();
            if (casesToRun.isEmpty()) {
                casesToRun = problem.testCases();
            }
        }

        ExecutionResult exec = isCustomProblem
                ? runCustomStdinInSandbox(lang, userCode, casesToRun)
                : runInSandbox(problem.id(), lang, userCode, casesToRun);
        long totalTime = Math.max(1, System.currentTimeMillis() - overallStart);

        if (exec.compileError != null) {
            if ("SUBMIT".equals(mode)) {
                recordSubmission(username, problem, lang, "COMPILATION ERROR", 0, casesToRun.size(), totalTime, userCode);
            }
            return new CodeExecutionResponse(
                    "COMPILATION_ERROR", "", exec.compileError, totalTime,
                    casesToRun.size(), 0, List.of(), "Compilation Error — check compiler output."
            );
        }

        if (exec.timedOut) {
            if ("SUBMIT".equals(mode)) {
                recordSubmission(username, problem, lang, "TIME LIMIT EXCEEDED", 0, casesToRun.size(), totalTime, userCode);
            }
            return new CodeExecutionResponse(
                    "TIME_LIMIT_EXCEEDED", exec.stdout,
                    "Execution timed out after " + EXEC_TIMEOUT_SECONDS + "s (possible infinite loop or slow complexity).",
                    totalTime, casesToRun.size(), 0, List.of(), "Time Limit Exceeded (> " + EXEC_TIMEOUT_SECONDS + "s)."
            );
        }

        if (exec.runtimeError != null && exec.outputs.isEmpty()) {
            if ("SUBMIT".equals(mode)) {
                recordSubmission(username, problem, lang, "RUNTIME ERROR", 0, casesToRun.size(), totalTime, userCode);
            }
            return new CodeExecutionResponse(
                    "RUNTIME_ERROR", exec.stdout, exec.runtimeError, totalTime,
                    casesToRun.size(), 0, List.of(), "Runtime Error encountered during execution."
            );
        }

        List<CodeExecutionRequest.TestCaseResult> results = new ArrayList<>();
        int passedCount = 0;

        for (int i = 0; i < casesToRun.size(); i++) {
            ProblemTestCase tc = casesToRun.get(i);
            String actual = i < exec.outputs.size() ? exec.outputs.get(i).trim() : "(no output)";
            boolean passed = hasCustomInput ? !actual.startsWith("ERR:") : normalize(actual).equals(normalize(tc.expectedOutput()));
            if (passed) passedCount++;

            String displayName = tc.isHidden() ? "Hidden Test Case #" + (i + 1) : tc.name();
            String displayInput = tc.isHidden() ? "[Hidden]" : tc.input();
            String displayExpected = tc.isHidden() ? "[Hidden]" : tc.expectedOutput();
            String displayActual = tc.isHidden() ? (passed ? "Matched" : "Mismatch / Failed") : actual;

            results.add(new CodeExecutionRequest.TestCaseResult(
                    displayName, displayInput, displayExpected, displayActual, passed, Math.max(1, totalTime / casesToRun.size())
            ));
        }

        boolean allPassed = passedCount == results.size();
        String status = hasCustomInput ? "PASSED" : (allPassed ? "PASSED" : (passedCount > 0 ? "PARTIAL" : "FAILED"));
        String verdict = hasCustomInput ? "CUSTOM RUN" : (allPassed ? "ACCEPTED" : "WRONG ANSWER");
        String message = hasCustomInput
                ? "Custom input executed successfully."
                : (allPassed
                ? ("SUBMIT".equals(mode) ? "Accepted! All " + results.size() + " test cases passed." : "All sample test cases passed! Click Submit to run hidden tests.")
                : passedCount + "/" + results.size() + " test cases passed.");

        if ("SUBMIT".equals(mode)) {
            recordSubmission(username, problem, lang, verdict, passedCount, results.size(), totalTime, userCode);
        }

        return new CodeExecutionResponse(
                status,
                exec.stdout,
                exec.runtimeError != null ? exec.runtimeError : "",
                totalTime,
                results.size(),
                passedCount,
                results,
                message
        );
    }

    private void recordSubmission(
            String username,
            CodingProblem problem,
            String lang,
            String verdict,
            int passed,
            int total,
            long timeMs,
            String code) {
        String key = username != null ? username : "anonymous";
        submissionHistory.computeIfAbsent(key, k -> Collections.synchronizedList(new ArrayList<>()))
                .add(0, new CodingSubmissionRecord(
                        UUID.randomUUID().toString().substring(0, 8).toUpperCase(),
                        problem.id(),
                        problem.title(),
                        lang,
                        verdict,
                        passed,
                        total,
                        timeMs,
                        code,
                        Instant.now().toString()
                ));
    }

    private String normalize(String s) {
        if (s == null) return "";
        return s.trim().replaceAll("\\s+", " ").replace("[ ", "[").replace(" ]", "]").replace(", ", ",");
    }

    private record ExecutionResult(List<String> outputs, String stdout, String compileError, String runtimeError, boolean timedOut) {}

    private ExecutionResult runInSandbox(String problemId, String lang, String userCode, List<ProblemTestCase> cases) {
        Path tempDir = null;
        try {
            tempDir = Files.createTempDirectory("aisamrat-code-");
            return switch (lang) {
                case "JAVA" -> executeJava(tempDir, problemId, userCode, cases);
                case "PYTHON" -> executePython(tempDir, problemId, userCode, cases);
                case "C" -> executeC(tempDir, problemId, userCode, cases);
                case "CPP" -> executeCpp(tempDir, problemId, userCode, cases);
                case "JAVASCRIPT" -> executeJavascript(tempDir, problemId, userCode, cases);
                default -> new ExecutionResult(List.of(), "", "Unsupported language: " + lang, null, false);
            };
        } catch (Exception e) {
            log.error("Code sandbox execution failure: {}", e.getMessage(), e);
            return new ExecutionResult(List.of(), "", null, "Sandbox error: " + e.getMessage(), false);
        } finally {
            cleanupTempDir(tempDir);
        }
    }

    private ExecutionResult runCustomStdinInSandbox(String lang, String userCode, List<ProblemTestCase> cases) {
        Path tempDir = null;
        try {
            tempDir = Files.createTempDirectory("aisamrat-custom-code-");
            List<String> execCmd;
            switch (lang) {
                case "JAVA" -> {
                    Files.writeString(tempDir.resolve("Solution.java"), userCode, StandardCharsets.UTF_8);
                    ProcessResult compile = runProcess(tempDir, List.of("javac", "Solution.java"));
                    if (compile.timedOut) return new ExecutionResult(List.of(), "", "Compilation timed out.", null, true);
                    if (compile.exitCode != 0) return new ExecutionResult(List.of(), "", cleanError(compile.stderr + "\n" + compile.stdout), null, false);
                    execCmd = List.of("java", "-Xmx128m", "Solution");
                }
                case "PYTHON" -> {
                    Files.writeString(tempDir.resolve("solution.py"), userCode, StandardCharsets.UTF_8);
                    execCmd = List.of("python3", "solution.py");
                }
                case "C" -> {
                    Files.writeString(tempDir.resolve("solution.c"), userCode, StandardCharsets.UTF_8);
                    ProcessResult compile = runProcess(tempDir, List.of("gcc", "-O2", "-std=c11", "solution.c", "-o", "sol_c", "-lm"));
                    if (compile.timedOut) return new ExecutionResult(List.of(), "", "Compilation timed out.", null, true);
                    if (compile.exitCode != 0) return new ExecutionResult(List.of(), "", cleanError(compile.stderr + "\n" + compile.stdout), null, false);
                    execCmd = List.of("./sol_c");
                }
                case "CPP" -> {
                    Files.writeString(tempDir.resolve("solution.cpp"), userCode, StandardCharsets.UTF_8);
                    ProcessResult compile = runProcess(tempDir, List.of("g++", "-O2", "-std=c++17", "solution.cpp", "-o", "sol_cpp"));
                    if (compile.timedOut) return new ExecutionResult(List.of(), "", "Compilation timed out.", null, true);
                    if (compile.exitCode != 0) return new ExecutionResult(List.of(), "", cleanError(compile.stderr + "\n" + compile.stdout), null, false);
                    execCmd = List.of("./sol_cpp");
                }
                case "JAVASCRIPT" -> {
                    Files.writeString(tempDir.resolve("solution.js"), userCode, StandardCharsets.UTF_8);
                    execCmd = List.of("node", "solution.js");
                }
                default -> {
                    return new ExecutionResult(List.of(), "", "Unsupported language: " + lang, null, false);
                }
            }

            List<String> outputs = new ArrayList<>();
            StringBuilder allErr = new StringBuilder();
            for (ProblemTestCase tc : cases) {
                ProcessResult run = runProcessWithStdin(tempDir, execCmd, tc.input());
                if (run.timedOut) return new ExecutionResult(outputs, "", null, "Time Limit Exceeded", true);
                if (run.exitCode != 0 && !run.stderr.isBlank()) {
                    allErr.append(run.stderr).append("\n");
                    outputs.add("ERR: " + cleanError(run.stderr));
                } else {
                    outputs.add(run.stdout.trim());
                }
            }
            String errStr = allErr.toString().trim();
            return new ExecutionResult(outputs, String.join("\n", outputs), null, errStr.isEmpty() ? null : errStr, false);
        } catch (Exception e) {
            log.error("Custom stdin sandbox failure: {}", e.getMessage(), e);
            return new ExecutionResult(List.of(), "", null, "Sandbox error: " + e.getMessage(), false);
        } finally {
            cleanupTempDir(tempDir);
        }
    }

    private void cleanupTempDir(Path tempDir) {
        if (tempDir == null) return;
        try {
            Files.walk(tempDir)
                    .sorted(Comparator.reverseOrder())
                    .forEach(p -> { try { Files.deleteIfExists(p); } catch (IOException ignored) {} });
        } catch (IOException ignored) {}
    }

    private ExecutionResult executeJava(Path dir, String problemId, String userCode, List<ProblemTestCase> cases) throws Exception {
        Files.writeString(dir.resolve("Solution.java"), userCode, StandardCharsets.UTF_8);
        Files.writeString(dir.resolve("MainRunner.java"), buildJavaRunner(problemId, cases), StandardCharsets.UTF_8);
        ProcessResult compile = runProcess(dir, List.of("javac", "Solution.java", "MainRunner.java"));
        if (compile.timedOut) return new ExecutionResult(List.of(), "", "Compilation timed out.", null, true);
        if (compile.exitCode != 0) return new ExecutionResult(List.of(), "", cleanError(compile.stderr + "\n" + compile.stdout), null, false);

        ProcessResult run = runProcess(dir, List.of("java", "-Xmx128m", "MainRunner"));
        if (run.timedOut) return new ExecutionResult(List.of(), run.stdout, null, "Time Limit Exceeded", true);
        return new ExecutionResult(parseMarkerOutputs(run.stdout), stripMarkers(run.stdout), null, run.exitCode != 0 ? cleanError(run.stderr) : null, false);
    }

    private ExecutionResult executePython(Path dir, String problemId, String userCode, List<ProblemTestCase> cases) throws Exception {
        Files.writeString(dir.resolve("solution.py"), userCode, StandardCharsets.UTF_8);
        Files.writeString(dir.resolve("runner.py"), buildPythonRunner(problemId, cases), StandardCharsets.UTF_8);
        ProcessResult run = runProcess(dir, List.of("python3", "runner.py"));
        if (run.timedOut) return new ExecutionResult(List.of(), run.stdout, null, "Time Limit Exceeded", true);
        if (run.exitCode != 0 && run.stdout.isBlank()) return new ExecutionResult(List.of(), "", cleanError(run.stderr), null, false);
        return new ExecutionResult(parseMarkerOutputs(run.stdout), stripMarkers(run.stdout), null, run.exitCode != 0 ? cleanError(run.stderr) : null, false);
    }

    private ExecutionResult executeC(Path dir, String problemId, String userCode, List<ProblemTestCase> cases) throws Exception {
        String runnerSrc = userCode + "\n\n" + buildCRunner(problemId, cases);
        Files.writeString(dir.resolve("runner.c"), runnerSrc, StandardCharsets.UTF_8);
        ProcessResult compile = runProcess(dir, List.of("gcc", "-O2", "-std=c11", "runner.c", "-o", "sol_c", "-lm"));
        if (compile.timedOut) return new ExecutionResult(List.of(), "", "Compilation timed out.", null, true);
        if (compile.exitCode != 0) return new ExecutionResult(List.of(), "", cleanError(compile.stderr + "\n" + compile.stdout), null, false);

        ProcessResult run = runProcess(dir, List.of("./sol_c"));
        if (run.timedOut) return new ExecutionResult(List.of(), run.stdout, null, "Time Limit Exceeded", true);
        return new ExecutionResult(parseMarkerOutputs(run.stdout), stripMarkers(run.stdout), null, run.exitCode != 0 ? cleanError(run.stderr) : null, false);
    }

    private ExecutionResult executeCpp(Path dir, String problemId, String userCode, List<ProblemTestCase> cases) throws Exception {
        String runnerSrc = userCode + "\n\n" + buildCppRunner(problemId, cases);
        Files.writeString(dir.resolve("runner.cpp"), runnerSrc, StandardCharsets.UTF_8);
        ProcessResult compile = runProcess(dir, List.of("g++", "-O2", "-std=c++17", "runner.cpp", "-o", "sol_cpp"));
        if (compile.timedOut) return new ExecutionResult(List.of(), "", "Compilation timed out.", null, true);
        if (compile.exitCode != 0) return new ExecutionResult(List.of(), "", cleanError(compile.stderr + "\n" + compile.stdout), null, false);

        ProcessResult run = runProcess(dir, List.of("./sol_cpp"));
        if (run.timedOut) return new ExecutionResult(List.of(), run.stdout, null, "Time Limit Exceeded", true);
        return new ExecutionResult(parseMarkerOutputs(run.stdout), stripMarkers(run.stdout), null, run.exitCode != 0 ? cleanError(run.stderr) : null, false);
    }

    private ExecutionResult executeJavascript(Path dir, String problemId, String userCode, List<ProblemTestCase> cases) throws Exception {
        Files.writeString(dir.resolve("runner.js"), buildJsRunner(problemId, userCode, cases), StandardCharsets.UTF_8);
        ProcessResult run = runProcess(dir, List.of("node", "runner.js"));
        if (run.timedOut) return new ExecutionResult(List.of(), run.stdout, null, "Time Limit Exceeded", true);
        if (run.exitCode != 0 && run.stdout.isBlank()) return new ExecutionResult(List.of(), "", cleanError(run.stderr), null, false);
        return new ExecutionResult(parseMarkerOutputs(run.stdout), stripMarkers(run.stdout), null, run.exitCode != 0 ? cleanError(run.stderr) : null, false);
    }

    private record ProcessResult(int exitCode, String stdout, String stderr, boolean timedOut) {}

    private ProcessResult runProcess(Path workDir, List<String> command) throws Exception {
        return runProcessWithStdin(workDir, command, null);
    }

    private ProcessResult runProcessWithStdin(Path workDir, List<String> command, String stdinData) throws Exception {
        ProcessBuilder pb = new ProcessBuilder(command);
        pb.directory(workDir.toFile());
        Process process = pb.start();

        if (stdinData != null) {
            try (OutputStream os = process.getOutputStream()) {
                os.write(stdinData.getBytes(StandardCharsets.UTF_8));
                os.flush();
            }
        } else {
            process.getOutputStream().close();
        }

        ExecutorService pool = Executors.newFixedThreadPool(2);
        Future<String> outFuture = pool.submit(() -> new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
        Future<String> errFuture = pool.submit(() -> new String(process.getErrorStream().readAllBytes(), StandardCharsets.UTF_8));

        boolean finished = process.waitFor(EXEC_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        if (!finished) {
            process.destroyForcibly();
            pool.shutdownNow();
            return new ProcessResult(-1, "", "Timed out", true);
        }

        String out = cap(outFuture.get(2, TimeUnit.SECONDS));
        String err = cap(errFuture.get(2, TimeUnit.SECONDS));
        pool.shutdown();
        return new ProcessResult(process.exitValue(), out, err, false);
    }

    private String cap(String s) {
        if (s == null) return "";
        return s.length() > 16000 ? s.substring(0, 16000) + "\n...[truncated]" : s;
    }

    private String cleanError(String err) {
        return err == null ? "" : err.trim();
    }

    private List<String> parseMarkerOutputs(String stdout) {
        List<String> list = new ArrayList<>();
        if (stdout == null) return list;
        for (String line : stdout.split("\\R")) {
            if (line.startsWith(TC_MARKER)) list.add(line.substring(TC_MARKER.length()));
        }
        return list;
    }

    private String stripMarkers(String stdout) {
        if (stdout == null) return "";
        StringBuilder sb = new StringBuilder();
        for (String line : stdout.split("\\R")) {
            if (!line.startsWith(TC_MARKER)) sb.append(line).append("\n");
        }
        return sb.toString().trim();
    }

    private String[] splitTwoArrays(String raw) {
        String[] parts = raw.split(";");
        String a1 = parts.length > 0 ? parts[0].trim() : "[]";
        String a2 = parts.length > 1 ? parts[1].trim() : "[]";
        return new String[]{a1, a2};
    }

    private int[] parseIntArray(String arrStr) {
        String clean = arrStr.replace("[", "").replace("]", "").trim();
        if (clean.isEmpty()) return new int[0];
        String[] parts = clean.split(",");
        int[] res = new int[parts.length];
        for (int i = 0; i < parts.length; i++) res[i] = Integer.parseInt(parts[i].trim());
        return res;
    }

    private String toCInit(int[] arr) {
        if (arr.length == 0) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < arr.length; i++) {
            if (i > 0) sb.append(", ");
            sb.append(arr[i]);
        }
        return sb.toString();
    }

    private String buildJavaRunner(String problemId, List<ProblemTestCase> cases) {
        StringBuilder calls = new StringBuilder();
        for (ProblemTestCase tc : cases) {
            String raw = tc.input();
            calls.append("        try {\n");
            switch (problemId) {
                case "two-sum" -> {
                    int split = raw.lastIndexOf(']');
                    String arrPart = split > 0 ? raw.substring(0, split + 1) : raw;
                    String targetPart = split > 0 && raw.length() > split + 1 ? raw.substring(split + 1).replace(",", "").trim() : "0";
                    calls.append("            int[] nums = parseArr(").append(javaStr(arrPart)).append(");\n");
                    calls.append("            int target = Integer.parseInt(").append(javaStr(targetPart)).append(");\n");
                    calls.append("            System.out.println(\"").append(TC_MARKER).append("\" + java.util.Arrays.toString(Solution.twoSum(nums, target)));\n");
                }
                case "palindrome-check" ->
                        calls.append("            System.out.println(\"").append(TC_MARKER).append("\" + Solution.isPalindrome(").append(javaStr(unquote(raw))).append("));\n");
                case "valid-parentheses" ->
                        calls.append("            System.out.println(\"").append(TC_MARKER).append("\" + Solution.isValid(").append(javaStr(unquote(raw))).append("));\n");
                case "max-subarray" ->
                        calls.append("            System.out.println(\"").append(TC_MARKER).append("\" + Solution.maxSubArray(parseArr(").append(javaStr(raw)).append(")));\n");
                case "trapping-rain-water" ->
                        calls.append("            System.out.println(\"").append(TC_MARKER).append("\" + Solution.trap(parseArr(").append(javaStr(raw)).append(")));\n");
                case "median-sorted-arrays" -> {
                    String[] two = splitTwoArrays(raw);
                    calls.append("            double m = Solution.findMedianSortedArrays(parseArr(").append(javaStr(two[0])).append("), parseArr(").append(javaStr(two[1])).append("));\n");
                    calls.append("            System.out.println(\"").append(TC_MARKER).append("\" + String.format(java.util.Locale.US, \"%.1f\", m));\n");
                }
            }
            calls.append("        } catch (Throwable t) { System.out.println(\"").append(TC_MARKER).append("ERR: \" + t.getMessage()); }\n");
        }

        return """
               public class MainRunner {
                   static int[] parseArr(String s) {
                       String clean = s.replace("[", "").replace("]", "").trim();
                       if (clean.isEmpty()) return new int[0];
                       String[] parts = clean.split(",");
                       int[] res = new int[parts.length];
                       for (int i = 0; i < parts.length; i++) res[i] = Integer.parseInt(parts[i].trim());
                       return res;
                   }
                   public static void main(String[] args) {
               """ + calls + """
                   }
               }
               """;
    }

    private String buildPythonRunner(String problemId, List<ProblemTestCase> cases) {
        StringBuilder calls = new StringBuilder();
        calls.append("import solution\n\n");
        for (ProblemTestCase tc : cases) {
            String raw = tc.input();
            calls.append("try:\n");
            switch (problemId) {
                case "two-sum" -> {
                    int split = raw.lastIndexOf(']');
                    String arrPart = split > 0 ? raw.substring(0, split + 1) : "[]";
                    String targetPart = split > 0 && raw.length() > split + 1 ? raw.substring(split + 1).replace(",", "").trim() : "0";
                    calls.append("    res = solution.two_sum(").append(arrPart).append(", ").append(targetPart).append(")\n");
                    calls.append("    print('").append(TC_MARKER).append("' + str(res))\n");
                }
                case "palindrome-check" -> {
                    calls.append("    res = solution.is_palindrome(").append(javaStr(unquote(raw))).append(")\n");
                    calls.append("    print('").append(TC_MARKER).append("' + ('true' if res else 'false'))\n");
                }
                case "valid-parentheses" -> {
                    calls.append("    res = solution.is_valid(").append(javaStr(unquote(raw))).append(")\n");
                    calls.append("    print('").append(TC_MARKER).append("' + ('true' if res else 'false'))\n");
                }
                case "max-subarray" ->
                        calls.append("    print('").append(TC_MARKER).append("' + str(solution.max_sub_array(").append(raw).append(")))\n");
                case "trapping-rain-water" ->
                        calls.append("    print('").append(TC_MARKER).append("' + str(solution.trap(").append(raw).append(")))\n");
                case "median-sorted-arrays" -> {
                    String[] two = splitTwoArrays(raw);
                    calls.append("    res = solution.find_median_sorted_arrays(").append(two[0]).append(", ").append(two[1]).append(")\n");
                    calls.append("    print('").append(TC_MARKER).append("' + f'{res:.1f}')\n");
                }
            }
            calls.append("except Exception as e:\n    print('").append(TC_MARKER).append("ERR: ' + str(e))\n");
        }
        return calls.toString();
    }

    private String buildCRunner(String problemId, List<ProblemTestCase> cases) {
        StringBuilder body = new StringBuilder();
        body.append("#include <stdio.h>\nint main(void) {\n");
        for (int i = 0; i < cases.size(); i++) {
            String raw = cases.get(i).input();
            body.append("    {\n");
            switch (problemId) {
                case "two-sum" -> {
                    int split = raw.lastIndexOf(']');
                    int[] arr = parseIntArray(split > 0 ? raw.substring(0, split + 1) : "[]");
                    String target = split > 0 && raw.length() > split + 1 ? raw.substring(split + 1).replace(",", "").trim() : "0";
                    body.append("        int a[] = {").append(toCInit(arr)).append("};\n");
                    body.append("        int rs = 0;\n");
                    body.append("        int* r = twoSum(a, ").append(arr.length).append(", ").append(target).append(", &rs);\n");
                    body.append("        printf(\"").append(TC_MARKER).append("[\");\n");
                    body.append("        for (int k = 0; k < rs; k++) printf(\"%s%d\", k ? \", \" : \"\", r[k]);\n");
                    body.append("        printf(\"]\\n\");\n");
                }
                case "palindrome-check" ->
                        body.append("        printf(\"").append(TC_MARKER).append("%s\\n\", isPalindrome(").append(javaStr(unquote(raw))).append(") ? \"true\" : \"false\");\n");
                case "valid-parentheses" ->
                        body.append("        printf(\"").append(TC_MARKER).append("%s\\n\", isValid(").append(javaStr(unquote(raw))).append(") ? \"true\" : \"false\");\n");
                case "max-subarray" -> {
                    int[] arr = parseIntArray(raw);
                    body.append("        int a[] = {").append(toCInit(arr)).append("};\n");
                    body.append("        printf(\"").append(TC_MARKER).append("%d\\n\", maxSubArray(a, ").append(arr.length).append("));\n");
                }
                case "trapping-rain-water" -> {
                    int[] arr = parseIntArray(raw);
                    body.append("        int a[] = {").append(toCInit(arr)).append("};\n");
                    body.append("        printf(\"").append(TC_MARKER).append("%d\\n\", trap(a, ").append(arr.length).append("));\n");
                }
                case "median-sorted-arrays" -> {
                    String[] two = splitTwoArrays(raw);
                    int[] a1 = parseIntArray(two[0]);
                    int[] a2 = parseIntArray(two[1]);
                    if (a1.length > 0) body.append("        int a1[] = {").append(toCInit(a1)).append("};\n");
                    else body.append("        int a1[1] = {0};\n");
                    if (a2.length > 0) body.append("        int a2[] = {").append(toCInit(a2)).append("};\n");
                    else body.append("        int a2[1] = {0};\n");
                    body.append("        printf(\"").append(TC_MARKER).append("%.1f\\n\", findMedianSortedArrays(a1, ").append(a1.length).append(", a2, ").append(a2.length).append("));\n");
                }
            }
            body.append("    }\n");
        }
        body.append("    return 0;\n}\n");
        return body.toString();
    }

    private String buildCppRunner(String problemId, List<ProblemTestCase> cases) {
        StringBuilder body = new StringBuilder();
        body.append("#include <iostream>\n#include <iomanip>\nint main() {\n    Solution sol;\n");
        for (ProblemTestCase tc : cases) {
            String raw = tc.input();
            body.append("    {\n");
            switch (problemId) {
                case "two-sum" -> {
                    int split = raw.lastIndexOf(']');
                    int[] arr = parseIntArray(split > 0 ? raw.substring(0, split + 1) : "[]");
                    String target = split > 0 && raw.length() > split + 1 ? raw.substring(split + 1).replace(",", "").trim() : "0";
                    body.append("        std::vector<int> v = {").append(toCInit(arr)).append("};\n");
                    body.append("        auto r = sol.twoSum(v, ").append(target).append(");\n");
                    body.append("        std::cout << \"").append(TC_MARKER).append("[\";\n");
                    body.append("        for (size_t k = 0; k < r.size(); k++) std::cout << (k ? \", \" : \"\") << r[k];\n");
                    body.append("        std::cout << \"]\\n\";\n");
                }
                case "palindrome-check" ->
                        body.append("        std::cout << \"").append(TC_MARKER).append("\" << (sol.isPalindrome(").append(javaStr(unquote(raw))).append(") ? \"true\" : \"false\") << \"\\n\";\n");
                case "valid-parentheses" ->
                        body.append("        std::cout << \"").append(TC_MARKER).append("\" << (sol.isValid(").append(javaStr(unquote(raw))).append(") ? \"true\" : \"false\") << \"\\n\";\n");
                case "max-subarray" -> {
                    int[] arr = parseIntArray(raw);
                    body.append("        std::vector<int> v = {").append(toCInit(arr)).append("};\n");
                    body.append("        std::cout << \"").append(TC_MARKER).append("\" << sol.maxSubArray(v) << \"\\n\";\n");
                }
                case "trapping-rain-water" -> {
                    int[] arr = parseIntArray(raw);
                    body.append("        std::vector<int> v = {").append(toCInit(arr)).append("};\n");
                    body.append("        std::cout << \"").append(TC_MARKER).append("\" << sol.trap(v) << \"\\n\";\n");
                }
                case "median-sorted-arrays" -> {
                    String[] two = splitTwoArrays(raw);
                    int[] a1 = parseIntArray(two[0]);
                    int[] a2 = parseIntArray(two[1]);
                    body.append("        std::vector<int> v1 = {").append(toCInit(a1)).append("};\n");
                    body.append("        std::vector<int> v2 = {").append(toCInit(a2)).append("};\n");
                    body.append("        std::cout << \"").append(TC_MARKER).append("\" << std::fixed << std::setprecision(1) << sol.findMedianSortedArrays(v1, v2) << \"\\n\";\n");
                }
            }
            body.append("    }\n");
        }
        body.append("    return 0;\n}\n");
        return body.toString();
    }

    private String buildJsRunner(String problemId, String userCode, List<ProblemTestCase> cases) {
        StringBuilder calls = new StringBuilder();
        calls.append(userCode).append("\n\n");
        for (ProblemTestCase tc : cases) {
            String raw = tc.input();
            calls.append("try {\n");
            switch (problemId) {
                case "two-sum" -> {
                    int split = raw.lastIndexOf(']');
                    String arrPart = split > 0 ? raw.substring(0, split + 1) : "[]";
                    String targetPart = split > 0 && raw.length() > split + 1 ? raw.substring(split + 1).replace(",", "").trim() : "0";
                    calls.append("  console.log('").append(TC_MARKER).append("' + JSON.stringify(twoSum(").append(arrPart).append(", ").append(targetPart).append(")));\n");
                }
                case "palindrome-check" ->
                        calls.append("  console.log('").append(TC_MARKER).append("' + String(Boolean(isPalindrome(").append(javaStr(unquote(raw))).append("))));\n");
                case "valid-parentheses" ->
                        calls.append("  console.log('").append(TC_MARKER).append("' + String(Boolean(isValid(").append(javaStr(unquote(raw))).append("))));\n");
                case "max-subarray" ->
                        calls.append("  console.log('").append(TC_MARKER).append("' + String(maxSubArray(").append(raw).append(")));\n");
                case "trapping-rain-water" ->
                        calls.append("  console.log('").append(TC_MARKER).append("' + String(trap(").append(raw).append(")));\n");
                case "median-sorted-arrays" -> {
                    String[] two = splitTwoArrays(raw);
                    calls.append("  console.log('").append(TC_MARKER).append("' + Number(findMedianSortedArrays(").append(two[0]).append(", ").append(two[1]).append(")).toFixed(1));\n");
                }
            }
            calls.append("} catch (e) { console.log('").append(TC_MARKER).append("ERR: ' + e.message); }\n");
        }
        return calls.toString();
    }

    private String unquote(String raw) {
        String t = raw.trim();
        if (t.length() >= 2 && t.startsWith("\"") && t.endsWith("\"")) {
            return t.substring(1, t.length() - 1);
        }
        return t;
    }

    private String javaStr(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "") + "\"";
    }
}
