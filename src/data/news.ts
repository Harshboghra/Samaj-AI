export type Category = 'AI & Tech' | 'Robotics' | 'Finance' | 'Global' | 'Future & Jobs'
export type Article = {
  id: number
  sourceUrl?: string
  verificationStatus?: string
  chainImpacts?: {chainKey:string;affectedStage:string;pathway:string;consumerEffect:string;evidenceLevel:string}[]
  category: Category
  title: string
  description: string
  overview: string
  why: string
  humanImpact: string
  outlook: string
  tags: string[]
  readingMinutes: number
  time: string
  tone: 'blue' | 'purple' | 'orange' | 'green' | 'pink'
  connections: { category: string; title: string; explanation: string }[]
}

export const categories: Category[] = ['AI & Tech', 'Robotics', 'Finance', 'Global', 'Future & Jobs']

