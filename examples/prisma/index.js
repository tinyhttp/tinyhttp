import 'dotenv/config'
import { or } from '@prisma/orm-postgres/orm-client'
import postgres from '@prisma/orm-postgres/runtime'
import { contractFromJson } from '@prisma/orm-postgres/static'
import { App } from '@tinyhttp/app'
import * as bodyParser from 'milliparsec'
import contractJson from './prisma/contract.json' with { type: 'json' }

const db = postgres({ contract: contractFromJson(contractJson), url: process.env.DATABASE_URL })
const { User, Post } = db.orm.public
const app = new App()

app.use(bodyParser.json())

app.post('/user', async (req, res) => {
  res.json(
    await User.create({
      email: req.body.email,
      name: req.body.name
    })
  )
})
app.post('/post', async (req, res) => {
  const { title, content, authorEmail } = req.body
  const result = await Post.create({
    title,
    content,
    published: false,
    author: (author) => author.connect({ email: authorEmail })
  })
  res.json(result)
})
app.put('/publish/:id', async (req, res) => {
  res.json(await Post.where({ id: Number(req.params.id) }).update({ published: true }))
})
app.delete('/post/:id', async (req, res) => {
  res.json(await Post.where({ id: Number(req.params.id) }).delete())
})
app.get('/post/:id', async (req, res) => {
  res.json(await Post.where({ id: Number(req.params.id) }).first())
})
app.get('/feed', async (_, res) => {
  res.json(await Post.where({ published: true }).include('author').all())
})
app.get('/filterPosts', async (req, res) => {
  const { searchString = '' } = req.query
  const pattern = `%${searchString}%`

  res.json(await Post.where((post) => or(post.title.like(pattern), post.content.like(pattern))).all())
})

app.listen(3000, () => console.log('Server ready at: http://localhost:3000'))
