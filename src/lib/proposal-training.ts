// Customer enablement options for the "Training and Enablement" slide near the
// end of the proposal. Course facts and links are as Nutanix publishes them.

export type TrainingFormat = { title: string; points: string[] };
export type TrainingCourse = { level: string; name: string; url: string; formats: TrainingFormat[] };

export const TRAINING_BOOTCAMP = {
  name: "Nutanix Bootcamps (FREE)",
  url: "https://www.nutanix.com/bootcamp",
  description:
    'The recurring 4-hour hands-on boot camp, "Nutanix AOS and AHV," will help you prepare to administer Nutanix Cloud Infrastructure (NCI) using Prism (which is comparable to vCenter).',
};

export const TRAINING_COURSES_INTRO =
  "Some customers like a formal training course for a thorough learning experience and/or to prepare for certification.";

export const TRAINING_COURSES: TrainingCourse[] = [
  {
    level: "Beginner-level training",
    name: "Nutanix Hybrid Cloud Fundamentals (NHCF)",
    url: "https://www.nutanix.com/support-services/training-certification/training/course-details-nutanix-hybrid-cloud-fundamentals",
    formats: [
      { title: "Self-Paced Online (FREE)", points: ["16 hours", "Video demonstration of labs"] },
      {
        title: "Instructor-Led (fee-based)",
        points: [
          "2 days",
          "Public delivery: virtual or in-person",
          "Private delivery: virtual",
          "Includes hands-on labs",
          "Comes with a free NCA certification exam voucher",
        ],
      },
    ],
  },
  {
    level: "Intermediate-level training",
    name: "Nutanix Enterprise Cloud Administration (ECA)",
    url: "https://www.nutanix.com/support-services/training-certification/training/course-details-nutanix-enterprise-cloud-administration",
    formats: [
      { title: "Self-Paced Online (FREE)", points: ["32 hours", "Video demonstrations of labs"] },
      {
        title: "Instructor-Led (fee-based)",
        points: [
          "4 days",
          "Public delivery: virtual or in-person",
          "Private delivery: virtual or in-person",
          "Includes hands-on labs",
          "Comes with a free NCP-MCI certification exam voucher",
        ],
      },
    ],
  },
];

export const TRAINING_RESOURCES: { name: string; url: string; note: string }[] = [
  {
    name: "Nutanix University Training",
    url: "https://www.nutanix.com/support-services/training-certification/training",
    note: "More info on training and certification",
  },
  {
    name: "Test Drives",
    url: "https://www.nutanix.com/one-platform",
    note: 'On-demand guided demos allow you to experience Nutanix products in action. No hardware, set-up, or download required. "Modernize Your Data Center" is probably most relevant for you.',
  },
];

export const TRAINING_CLOSING =
  "Where Nutanix Professional Services is part of the engagement, knowledge transfer is included in service delivery. If you have any questions, just let us know.";
