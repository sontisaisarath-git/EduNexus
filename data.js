/* ============================================================
   Nexi data — subjects, sample PYQs, lessons, flashcards, facts
   ============================================================ */
const DATA = {
  subjects: [
    'Data Structures & Algorithms',
    'Operating Systems',
    'Database Management Systems',
    'Computer Networks',
    'Digital Logic & Microprocessors',
    'Machine Learning'
  ],
  doubtChips: [
    'What is deadlock?',
    'Explain binary search time complexity',
    'What is ACID in DBMS?',
    'TCP vs UDP'
  ],
  weakTips: [
    'Re-read the exact PDF page or definition where the missed concept appears.',
    'Explain the concept aloud in 2–3 sentences before looking at notes.',
    'Do a quick 5-question quiz on weak topics before moving to new pages.'
  ],
  plannerConfig: {
    unevenPattern: [2, 1, 3, 2, 1],
    maxCarryoverPerDay: 4
  },
  questions: [
    {
      id: 'pyq1', subject: 'Data Structures & Algorithms', topic: 'Trees & Traversal',
      year: 2024, exam: 'Sem Exam',
      q: 'In a binary search tree (BST), an inorder traversal visits nodes in which order?',
      options: ['Preorder', 'Ascending sorted order', 'Descending sorted order', 'Level order'],
      a: 1,
      why: 'Inorder visits Left → Root → Right, which produces keys in non-decreasing (ascending) order in a valid BST.'
    },
    {
      id: 'pyq2', subject: 'Operating Systems', topic: 'Deadlocks',
      year: 2024, exam: 'GATE',
      q: 'Which of the following is NOT one of Coffman’s four necessary conditions for deadlock?',
      options: ['Mutual exclusion', 'Hold and wait', 'Preemption', 'Circular wait'],
      a: 2,
      why: 'No preemption (not preemption) is a necessary condition; resources cannot be forcibly taken away.'
    },
    {
      id: 'pyq3', subject: 'Database Management Systems', topic: 'Normalization',
      year: 2023, exam: 'Sem Exam',
      q: 'A relation is in Boyce-Codd Normal Form (BCNF) if for every non-trivial functional dependency X → Y:',
      options: ['Y is a prime attribute', 'X is a superkey', 'There are no multivalued dependencies', 'Y is a subset of X'],
      a: 1,
      why: 'BCNF requires the determinant X of every non-trivial functional dependency X → Y to be a superkey.'
    },
    {
      id: 'pyq4', subject: 'Computer Networks', topic: 'Transport Layer',
      year: 2024, exam: 'Placement',
      q: 'Which protocol provides connection-oriented, reliable, ordered byte-stream delivery?',
      options: ['UDP', 'IP', 'TCP', 'ARP'],
      a: 2,
      why: 'TCP uses sequence numbers, acknowledgements, and retransmissions to guarantee reliable ordered delivery.'
    },
    {
      id: 'pyq5', subject: 'Digital Logic & Microprocessors', topic: 'Boolean & Gates',
      year: 2023, exam: 'Uni Test',
      q: 'A NAND gate with both inputs tied together acts as which logic gate?',
      options: ['AND', 'OR', 'NOT (Inverter)', 'XOR'],
      a: 2,
      why: 'When both inputs of a NAND gate are A, output is (A·A)\' = A\' — a NOT gate.'
    },
    {
      id: 'pyq6', subject: 'Machine Learning', topic: 'Model Evaluation',
      year: 2024, exam: 'GATE',
      q: 'Why is accuracy misleading on a heavily imbalanced dataset (e.g., 99% normal, 1% fraud)?',
      options: [
        'Accuracy cannot be computed for binary tasks',
        'Predicting all normal gives 99% accuracy while catching 0% fraud',
        'Accuracy ignores true negatives completely',
        'Imbalanced data causes zero training loss'
      ],
      a: 1,
      why: 'A trivial majority-class classifier gets high accuracy while failing on the rare positive class; precision/recall/F1 are better.'
    }
  ],
  lessons: [
    {
      id: 'l1', subject: 'Operating Systems', topic: 'Process & Threads',
      title: 'Processes vs. Threads',
      intro: 'A process is an independent program in execution with its own address space, while a thread is a lightweight execution unit within a process.',
      steps: [
        ['Address Space', 'Processes have isolated memory spaces; threads in the same process share code, heap, and open files.'],
        ['Context Switch Cost', 'Switching processes requires heavier OS/MMU state changes than switching threads inside the same process.'],
        ['Fault Isolation', 'One crashing process does not corrupt another process directly; a bad pointer in a thread can affect the whole process.']
      ],
      example: 'A web browser can run separate tabs/processes for stability while using threads inside a tab to fetch images and render layout.',
      keys: ['process', 'thread', 'threads', 'context switch', 'address space']
    },
    {
      id: 'l2', subject: 'Database Management Systems', topic: 'Indexing & Keys',
      title: 'Primary Key vs. Foreign Key',
      intro: 'Keys enforce uniqueness and referential integrity across relational tables.',
      steps: [
        ['Primary Key', 'Uniquely identifies every row in a table and cannot contain NULL values.'],
        ['Foreign Key', 'A column (or set of columns) in one table referencing a candidate/primary key in another table.'],
        ['Referential Integrity', 'Prevents orphan child records unless cascading rules or matching parent keys exist.']
      ],
      example: 'In an Orders table, customer_id is a foreign key pointing to id in the Customers table.',
      keys: ['primary key', 'foreign key', 'referential integrity', 'candidate key']
    },
    {
      id: 'l3', subject: 'Data Structures & Algorithms', topic: 'Hashing & Search',
      title: 'Binary Search & Time Complexity',
      intro: 'Binary search halves the search space each step on a sorted array.',
      steps: [
        ['Precondition', 'Elements must be sorted so comparing the middle element tells you which half to discard.'],
        ['Recurrence', 'T(n) = T(n/2) + O(1), which solves to O(log n) worst-case time.'],
        ['Space', 'Iterative binary search uses O(1) auxiliary space; recursive uses O(log n) call stack space.']
      ],
      example: 'Finding a word in a 1,024-page sorted dictionary takes at most 10 comparisons (2^10 = 1024).',
      keys: ['binary search', 'log n', 'time complexity', 'sorted']
    }
  ],
  facts: [
    {
      k: ['deadlock', 'coffman'],
      a: '<b>Deadlock</b> happens when processes wait cyclically for resources held by each other and cannot proceed. The 4 necessary conditions are <b>Mutual Exclusion</b>, <b>Hold and Wait</b>, <b>No Preemption</b>, and <b>Circular Wait</b>.'
    },
    {
      k: ['acid', 'atomicity', 'consistency', 'isolation', 'durability'],
      a: '<b>ACID</b> stands for <b>Atomicity</b> (all or nothing), <b>Consistency</b> (valid state transitions), <b>Isolation</b> (concurrent transactions don’t interfere), and <b>Durability</b> (committed data survives crashes).'
    },
    {
      k: ['tcp', 'udp', 'tcp vs udp'],
      a: '<b>TCP</b> is connection-oriented, reliable, and ordered (good for HTTP, file transfer). <b>UDP</b> is connectionless, low-overhead, and faster with no delivery guarantee (good for live streaming, gaming, DNS).'
    }
  ],
  flashcards: [
    { id: 'fc1', subject: 'Data Structures & Algorithms', front: 'Big-O of Binary Search', back: 'O(log n) time in worst/average case on a sorted array; O(1) space iteratively.' },
    { id: 'fc2', subject: 'Operating Systems', front: 'Paging', back: 'Divides logical memory into fixed-size pages and physical memory into frames to eliminate external fragmentation.' },
    { id: 'fc3', subject: 'Database Management Systems', front: 'ACID Properties', back: 'Atomicity, Consistency, Isolation, Durability — guarantees reliable database transactions.' },
    { id: 'fc4', subject: 'Computer Networks', front: 'Subnet Mask', back: 'Separates the network prefix from the host identifier in an IPv4 address.' }
  ]
};