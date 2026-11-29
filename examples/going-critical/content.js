// Copy, sources and confidence labels. Verified text: do not edit in scene files.
// tag: c = Confirmed, s = Supported, m = My read. links: [label, url, short quote?]
export const CONTENT = {
 "court": [
  {
   "kicker": "Chicago · 2 December 1942",
   "head": "A squash court under a football stand.",
   "body": "Inside it sits a pile of graphite bricks seeded with uranium, and one counter that clicks.",
   "chip": {
    "tag": "c",
    "why": "Official US history, matched by Argonne and the APS.",
    "links": [
     [
      "US Dept of Energy, The First Reactor",
      "https://www.energy.gov/sites/default/files/The%20First%20Reactor.pdf",
      "in a racquets court underneath the West Stands"
     ]
    ]
   }
  },
  {
   "kicker": "The experiment",
   "head": "A man pulls one rod out of the pile, six inches at a time.",
   "body": "After each pull the clicking speeds up, then levels off. So he pulls again.",
   "chip": {
    "tag": "c",
    "why": "Eyewitness accounts collected in Fermi’s biography.",
    "links": [
     [
      "TIME, from Schwartz’s Fermi biography",
      "https://time.com/5043967/first-nuclear-chain-reaction",
      "six inches at a time"
     ]
    ]
   }
  },
  {
   "kicker": "3:25 pm",
   "head": "The clicking stops levelling off.",
   "body": "The reaction now feeds itself. Fermi announces that the pile is self-sustaining.",
   "chip": {
    "tag": "c",
    "why": "Argonne, the APS and the DOE history give the same time.",
    "links": [
     [
      "Argonne National Laboratory",
      "https://www.anl.gov/article/7-things-you-might-not-know-about-the-worlds-first-nuclear-reactor",
      "Fermi announced it had become self-sustaining"
     ]
    ]
   }
  },
  {
   "kicker": "3:53 pm",
   "head": "It made about half a watt. After 28 minutes they pushed the rod back in.",
   "body": "The first chain reaction ended on schedule, because the people who started it could stop it.",
   "chip": {
    "tag": "c",
    "why": "Two independent accounts.",
    "links": [
     [
      "American Physical Society",
      "https://aps.org/publications/apsnews/201112/physicshistory.cfm",
      "Fermi shut down the reaction 28 minutes later"
     ],
     [
      "University of Chicago Magazine",
      "https://mag.uchicago.edu/science-medicine/manhattans-critical-moment",
      "producing half a watt of power"
     ]
    ]
   }
  }
 ],
 "title": [
  {
   "kicker": "A talk on the intelligence explosion · November 2026",
   "head": "Going Critical",
   "body": "The same kind of experiment is running again. This time the pile is AI research.",
   "chip": {
    "tag": "m",
    "why": "The reactor is my analogy. Every number that follows carries its source.",
    "links": []
   },
   "center": true
  }
 ],
 "lattice": [
  {
   "kicker": "1965 · I.J. Good",
   "head": "“there would then unquestionably be an ‘intelligence explosion’”",
   "body": "His argument: a machine that can design better machines starts a chain reaction in ability.",
   "chip": {
    "tag": "c",
    "why": "Good’s 1965 paper, read through a secondary copy.",
    "links": [
     [
      "Good 1965, as quoted by Stuart Russell",
      "https://people.eecs.berkeley.edu/~russell/research/future.html"
     ]
    ]
   }
  },
  {
   "kicker": "One number",
   "head": "Call it k: how much new progress each step of AI progress sets off.",
   "body": "Below 1, every chain dies out. Progress continues only while people keep adding sparks.",
   "chip": {
    "tag": "m",
    "why": "k comes from reactor physics. Applying it to AI research is my analogy.",
    "links": [
     [
      "Wikipedia, Nuclear reactor physics",
      "https://en.wikipedia.org/wiki/Nuclear_reactor_physics",
      "when the reactor is critical, k = 1"
     ]
    ]
   }
  },
  {
   "kicker": "Critical",
   "head": "At k = 1 the chain keeps itself going. Above 1 it grows without help.",
   "body": "That crossing is what “critical” means. For AI research, it is the intelligence explosion.",
   "chip": {
    "tag": "m",
    "why": "Same analogy. The definition of critical is standard physics.",
    "links": [
     [
      "Wikipedia, Nuclear reactor physics",
      "https://en.wikipedia.org/wiki/Nuclear_reactor_physics"
     ]
    ]
   }
  }
 ],
 "panel": [
  {
   "kicker": "5 November 2026 · METR",
   "head": "This month an outside team read the counter.",
   "body": "After 11 weeks inside Anthropic, METR judged its models are improving at about twice the earlier rate, and put roughly 80% of that down to AI.",
   "chip": {
    "tag": "s",
    "why": "One audit at one lab, with most of the evidence redacted.",
    "links": [
     [
      "METR, 5 Nov 2026",
      "https://metr.org/blog/2026-11-05-anthropic-ai-rd-acceleration-assessment",
      "around twice the rate"
     ]
    ]
   }
  },
  {
   "kicker": "Reading the dial",
   "head": "A pile at k = 0.5 doubles whatever you feed it.",
   "body": "So twice the pace puts the needle halfway to critical. METR’s own range, 1.3× to 3×, puts it between 0.23 and 0.67.",
   "chip": {
    "tag": "m",
    "why": "The formula is standard physics. Mapping METR’s 2× onto it is mine.",
    "links": [
     [
      "Los Alamos abstract on subcritical multiplication",
      "https://core.ac.uk/works/135864458",
      "M will be related to the effective multiplication factor"
     ],
     [
      "METR, 5 Nov 2026",
      "https://metr.org/blog/2026-11-05-anthropic-ai-rd-acceleration-assessment"
     ]
    ]
   }
  },
  {
   "kicker": "Anthropic’s own measure",
   "big": "26%",
   "head": "And the rod is still coming out.",
   "body": "Claude led under 1% of Anthropic’s AI R&amp;D tasks in February 2026. By August it led 26%.",
   "chip": {
    "tag": "s",
    "why": "Self-reported by Anthropic, on a scale designed by Epoch AI.",
    "links": [
     [
      "Anthropic Institute",
      "https://www.anthropic.com/institute/measuring-pace-of-ai-development",
      "Claude ‘leads’ 26% of Anthropic’s AI R&amp;D work"
     ]
    ]
   },
   "count": {
    "to": 26,
    "suf": "%",
    "dur": 2.9
   }
  }
 ],
 "wall": [
  {
   "kicker": "2019 · GPT-2",
   "head": "The longest task AI could finish alone took 2 seconds.",
   "body": "One dot is one 2-second task, measured at 50% success.",
   "chip": {
    "tag": "c",
    "why": "METR’s published time-horizon measurements.",
    "links": [
     [
      "METR time horizons, table on Wikipedia",
      "https://en.wikipedia.org/wiki/METR"
     ]
    ]
   }
  },
  {
   "kicker": "Seven years",
   "head": "It has doubled about 15 times since.",
   "body": "By April 2026 the newest model handled at least 16 hours. METR’s test cannot measure past that.",
   "chip": {
    "tag": "c",
    "why": "Same table. Above 16 hours METR calls its own numbers unreliable.",
    "links": [
     [
      "METR time horizons, table on Wikipedia",
      "https://en.wikipedia.org/wiki/METR",
      "Measurements above 16 [hours] are unreliable"
     ]
    ]
   }
  },
  {
   "kicker": "The trend",
   "head": "Each doubling now takes about 131 days.",
   "body": "Carry the line forward and it reaches 174 hours, a full work-month, in May 2027. The 80% range runs from December 2026 to July 2028.",
   "chip": {
    "tag": "s",
    "why": "A straight-line extrapolation. The same review’s text says about June 2027.",
    "links": [
     [
      "METR, Jan 2026",
      "https://metr.org/blog/2026-01-29-time-horizon-1-1/",
      "The post-2023 doubling-time is 131 days under TH1.1"
     ],
     [
      "Forecasting Research Institute review, Nov 2026",
      "https://forecastingresearch.org/research/recursive-self-improvement"
     ]
    ]
   }
  }
 ],
 "plant": [
  {
   "kicker": "Fuel · money",
   "big": "$828B",
   "head": "Five companies will spend up to $828 billion on infrastructure this year.",
   "body": "Amazon, Alphabet, Meta, Microsoft and SpaceX. Their executives name AI capacity as the main driver of the increase.",
   "chip": {
    "tag": "c",
    "why": "Each company’s own guidance, compiled by HyperAI.",
    "links": [
     [
      "HyperAI roundup of Q3 guidance",
      "https://hyper.ai/en/stories/243495b33adb20d879ecfc2fd066269b",
      "as much as $828 billion in capital expenditures in 2026"
     ]
    ]
   },
   "count": {
    "to": 828,
    "pre": "$",
    "suf": "B"
   }
  },
  {
   "kicker": "Fuel · revenue",
   "big": "$105B",
   "head": "OpenAI and Anthropic now earn at a combined rate of $105 billion a year.",
   "body": "That is 3.5 times the $30 billion they started 2026 with.",
   "chip": {
    "tag": "s",
    "why": "Run rates are self-reported or leaked.",
    "links": [
     [
      "Epoch AI, 27 Aug 2026",
      "https://epoch.ai/gradient-updates/an-update-on-ais-most-important-number",
      "from $30B to $105B combined"
     ]
    ]
   },
   "count": {
    "to": 105,
    "pre": "$",
    "suf": "B"
   }
  },
  {
   "kicker": "Fuel · power",
   "big": "132 GW",
   "head": "Data centers draw 132 gigawatts this year.",
   "body": "Up from 104 last year. Forecasts for 2030 run from 200 to 290.",
   "chip": {
    "tag": "s",
    "why": "The 2030 figures are forecasts from two firms that measure different things.",
    "links": [
     [
      "Gartner, 10 June 2026",
      "https://www.gartner.com/en/newsroom/press-releases/2026-06-10-gartner-says-data-center-electricity-demand-to-grow-26-percent-in-2026",
      "reach 132 gigawatts (GW), up from 104GW in 2025"
     ],
     [
      "JLL 2026 outlook",
      "https://www.jll.com/en-ae/insights/market-outlook/data-center-outlook",
      "By 2030, global data center capacity could reach 200 GW."
     ]
    ]
   },
   "count": {
    "to": 132,
    "suf": " GW"
   }
  },
  {
   "kicker": "Fuel · price",
   "big": "13×",
   "head": "A fixed level of AI ability gets about 13 times cheaper every year.",
   "body": "A stricter MIT method says 5 to 10 times. Either way, last year’s frontier becomes cheap enough to run in bulk.",
   "chip": {
    "tag": "c",
    "why": "Two independent studies agree on a steep fall and differ on the rate.",
    "links": [
     [
      "Epoch AI, The plunging price of thought",
      "https://epoch.ai/publications/the-plunging-price-of-thought",
      "about 47% per quarter, or 13x per year"
     ],
     [
      "MIT study, arXiv 2511.23455",
      "https://arxiv.org/abs/2511.23455v2",
      "around 5× to 10× per year"
     ]
    ]
   },
   "count": {
    "to": 13,
    "suf": "×"
   }
  }
 ],
 "flow": [
  {
   "kicker": "September 2026 · OpenAI",
   "big": "10,000",
   "head": "About 10,000 agents work on one problem for 88 hours.",
   "body": "Each point of light here is one agent.",
   "chip": {
    "tag": "s",
    "why": "Figures from the paper that reviews the run.",
    "links": [
     [
      "arXiv 2609.35719, section 2.3",
      "https://arxiv.org/pdf/2609.35719"
     ]
    ]
   },
   "count": {
    "to": 10000,
    "sep": true,
    "dur": 1.8
   }
  },
  {
   "kicker": "What came back",
   "head": "A 166-page claimed proof about Navier-Stokes.",
   "body": "Its status is “neither confirmed nor refuted”. Reviewers at King’s College London say the written proof and its machine-checked version appear to differ.",
   "chip": {
    "tag": "s",
    "why": "The claim is real. Whether it holds is open.",
    "links": [
     [
      "arXiv 2609.35719",
      "https://arxiv.org/pdf/2609.35719",
      "neither confirmed nor refuted"
     ],
     [
      "arXiv 2607.07779",
      "https://arxiv.org/pdf/2607.07779",
      "a 166-page manuscript and a Lean repository"
     ],
     [
      "King’s College London",
      "https://www.kcl.ac.uk/news/openais-navier-stokes-proof-called-into-question",
      "make different mathematical claims"
     ]
    ]
   }
  }
 ],
 "threshold": [
  {
   "kicker": "10 November 2026 · AI Futures Project",
   "head": "The authors of AI 2027 now expect a superhuman AI researcher during 2027.",
   "body": "Their medians are May for Kokotajlo and August for Lifland. In this talk’s terms, that is the needle reaching 1.",
   "chip": {
    "tag": "s",
    "why": "One group’s medians. The needle reading is my analogy.",
    "links": [
     [
      "AI Futures Project update, 10 Nov 2026",
      "https://www.lesswrong.com/posts/f9PajMLmBYzmWzyDv/aifp-looks-like-the-intelligence-explosion-will-ha",
      "Looks Like the Intelligence Explosion Will Happen in 2027 After All"
     ]
    ]
   }
  },
  {
   "kicker": "A slower view",
   "head": "Other forecasters give it less than even odds by then.",
   "body": "<div class=\"bars\"><div class=\"barrow\"><span>36%</span><div class=\"track\"><div class=\"fill\" data-w=\"36%\"></div></div><small>AI forecaster ensemble</small></div><div class=\"barrow\"><span>12%</span><div class=\"track\"><div class=\"fill dim\" data-w=\"12%\"></div></div><small>statistical trend model</small></div></div>Odds of a “fast year” by the end of 2027. By the end of 2030 the two methods say 61% and 38%.",
   "chip": {
    "tag": "s",
    "why": "One review, whose two methods disagree by a factor of three.",
    "links": [
     [
      "Forecasting Research Institute review, Nov 2026",
      "https://forecastingresearch.org/research/recursive-self-improvement"
     ]
    ]
   }
  }
 ],
 "corridor": [
  {
   "kicker": "If it does cross",
   "head": "A century of progress could arrive in about ten years.",
   "body": "That is Forethought’s estimate of what follows once AI can do the research. Each gate here is one year of progress at the old pace.",
   "chip": {
    "tag": "s",
    "why": "A reasoned model from 2025, with no measurement behind it yet.",
    "links": [
     [
      "MacAskill and Moorhouse, Forethought",
      "https://newsletter.forethought.org/p/preparing-for-the-intelligence-explosion",
      "a century of technological progress in a decade"
     ]
    ]
   }
  }
 ],
 "stop": [
  {
   "kicker": "Back in Chicago",
   "head": "The 1942 pile had three ways to stop.",
   "body": "<ul><li data-n=\"01\">An automatic control rod.</li><li data-n=\"02\">A second rod hung on a rope, with a man holding an axe.</li><li data-n=\"03\">A squad ready to flood the pile with cadmium solution.</li></ul>",
   "chip": {
    "tag": "c",
    "why": "DOE history, matched by Argonne.",
    "links": [
     [
      "DOE Manhattan Project history",
      "https://www.osti.gov/opennet/manhattan-project-history/Events/1942-1944_pu/cp-1_critical.htm",
      "an improbable nuclear safety device: an axe"
     ]
    ]
   }
  },
  {
   "kicker": "This time",
   "head": "The labs building this say they cannot yet run it safely.",
   "body": "That has been OpenAI’s position since September. Anthropic writes that full self-improvement could “increase the risks of humans losing control over AI systems”.",
   "chip": {
    "tag": "s",
    "why": "Anthropic’s own words, plus OpenAI’s position as reported by O’Reilly Radar.",
    "links": [
     [
      "Anthropic Institute, June 2026",
      "https://www.anthropic.com/institute/recursive-self-improvement"
     ],
     [
      "O’Reilly Radar",
      "https://www.oreilly.com/radar/who-builds-the-next-model",
      "no human can review that much of it"
     ]
    ]
   }
  },
  {
   "kicker": "The review gap",
   "big": "97 of 1,596",
   "head": "Output already outruns the people checking it.",
   "body": "One model found over 10,000 serious software flaws in a month. Maintainers had fixed 97 of the first 1,596 disclosed.",
   "chip": {
    "tag": "s",
    "why": "Counts from Anthropic and a Cloud Security Alliance note, with no outside recount.",
    "links": [
     [
      "Anthropic, 22 May 2026",
      "https://www.anthropic.com/research/glasswing-initial-update",
      "more than ten thousand high- or critical-severity vulnerabilities"
     ],
     [
      "Cloud Security Alliance note, 8 June 2026",
      "https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/06/CSA_research_note_glasswing_ai_vuln_patching_deficit_20260608-csa-styled.pdf",
      "Only 97 Fixed"
     ]
    ]
   }
  }
 ],
 "fizzle": [
  {
   "kicker": "The case against",
   "head": "It may also fizzle.",
   "body": "<ul><li data-n=\"01\">People still choose the research: “humans still supply most of the research judgment”.</li><li data-n=\"02\">Long tasks still fail. The 16-hour model manages about 3 hours at 80% success.</li><li data-n=\"03\">The key audit is mostly redacted.</li><li data-n=\"04\">16 of 25 researchers interviewed voiced doubts about the feedback loop.</li></ul>",
   "chip": {
    "tag": "s",
    "why": "Each objection is documented. How much they slow things is open.",
    "links": [
     [
      "Forecasting Research Institute review, Nov 2026",
      "https://forecastingresearch.org/research/recursive-self-improvement"
     ],
     [
      "METR time horizons, table on Wikipedia",
      "https://en.wikipedia.org/wiki/METR"
     ]
    ]
   }
  }
 ],
 "watch": [
  {
   "kicker": "The control room",
   "head": "Six needles to watch.",
   "body": "",
   "chip": {
    "tag": "c",
    "why": "Each figure appears earlier with its source. The Sources button has the full list.",
    "links": []
   }
  },
  {
   "kicker": "The ask",
   "head": "Plan around 2027. Recheck these six at the end of March.",
   "body": "The needle sits about halfway and the rod is still coming out. If the six keep climbing through March 2027, treat the 2027 forecasts as the base case.",
   "chip": {
    "tag": "m",
    "why": "My judgment from the evidence in this talk. No source says “plan around 2027” outright.",
    "links": []
   }
  }
 ]
};

export const GAUGES = [
 [
  "2×",
  "R&amp;D speed-up at one frontier lab",
  "METR · Nov 2026"
 ],
 [
  "26%",
  "of lab R&amp;D tasks led by AI",
  "Anthropic · Aug 2026"
 ],
 [
  "16 h+",
  "longest task at 50% success",
  "METR · Apr 2026"
 ],
 [
  "$828B",
  "top of 2026 capex guidance",
  "five firms · Q3 2026"
 ],
 [
  "$105B",
  "OpenAI plus Anthropic run rate",
  "Epoch AI · Aug 2026"
 ],
 [
  "2027",
  "median for a superhuman AI researcher",
  "AI Futures · Nov 2026"
 ]
];
