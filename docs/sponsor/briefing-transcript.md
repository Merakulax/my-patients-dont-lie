# Avelios HackaTUM sponsor briefing transcript

27 November 2026, Berlin time

[Original Granola meeting note](https://notes.granola.ai/t/0519ce82-3318-45a4-a162-d9f09baa03c4-008umkv4)

Granola captured the briefing on a single microphone and did not identify individual speakers.

## 20:29:26

Seems like a lot of people are interested in our challenge.
The face change.
I'm Martin, this is Andreas.
We are both from the machine learning team.
I joined roughly a year ago at Avelius, and since then I've been building up a team of now 14 people, and today we are going a bit deeper into the challenge we are giving you.
And where we hope to come up with some very nice solutions which are challenging of how we would have tackled this.

## 20:29:55

Yeah, let's jump into it.
Just have a quick overview again over what you've seen already.
I think I just jump over these really quick and then I'll open it generally to some questions from your side.
So what we are trying to tackle here is that medical students have to train at some point how do you actually interact with a patient, right?
And for this, there come multiple challenges in.
We will go into some a bit deeper, but currently the fact is that we need some trained actor we have to book who can then actually take the role of a patient so we can train with him.
And as you can expect, this is quite limited.
So let's maybe jump into some of the challenges we are facing if we want to automate and build a system for this which we can kind of use on demand, right?
I think we've seen most of these slides already.
One of the slides we kind of presented earlier on that we have multiple dimensions which you could focus on if you're trying to tackle this challenge, right?
I mean, you can more focus on, on just building something which is Very latency low, capturing medical terms, medical, medical setting with voice really well.

## 20:31:08

handles all of the voice input and then in the end also the voice output again.
Then in general, also the 5th point I think we didn't mention in detail earlier is creating how the medical history of this patient actually looks like.
So for example, it would not make sense to have a patient who has a condition which, for example, only a female can have, but then we tell the patient to be a male, right?
I mean, it should be consistent.
Generally, I don't expect you guys to have any medical knowledge.
It just should be concise of the medical history you're using there.

## 20:31:49

At the end of the session the person has with this assistant you're building, we might give him some feedback on what he can improve, what he can ask, maybe some empathy he didn't take in.
Also, it could be that if you're more interested in the UI or building something you can interact with, you can focus on the avatar, for example, and an avatar, for example, or in general detecting facial expressions of the person.
Or generally also be putting more emotions in the voice output.

## 20:32:22

Yes, and also finding out how do you best build a system which doesn't just give you all of the relevant information you're trying to look for in the first answer as soon as you give it, but I mean, you have to challenge it, you actually have to dig deeper.
You might even get answers which sometimes not fully fit to what you then later on get as answers, right?
I mean, it doesn't always have to be concise what the patient tells you in the beginning.
He's very minimalistic and then he might change also what he stated earlier on.
Those things you can also take into consideration.

## 20:33:02

So in general, we want to keep it quite open on what direction you're going on, but we would like you to dig into one area deeper and focus on one specific area.
You don't have to tackle everything at the same time.
We wrote down some additional risks which we think is gonna be something we will face when you're working on this.
Firstly, of course, it's general latency.
How do you build a system which is high quality and gives you all of these requirements, but we don't have to wait 30 seconds for an answer as soon as it processes what you've,  how you've spoken to him.
I mean, the second point with selective disclosure I already mentioned.
Third point as well.
Then the fourth point, you might think the Medical student which is speaking, and it's not necessarily always saying everything straight away.
There's like, in general, might be input noise, he might correct himself how he's saying something.
This is general how you process The speech is something you can also focus on or will face, I think, an issue you'll face.
And then finally, also, how do you evaluate whether what you're building

## 20:34:12

And how the patient behaves, how do you evaluate if that is actually the correct way, right?
We don't want just one video of you which Was a lucky run which you might have gotten out of 30 tries, but how do you evaluate if this is actually a working system and show this to us?
So I mean, I also mentioned this before.
I mean, generally these are some points you can focus on in order to show us if the demo actually works or not.
And especially the last one is quite important, that you should early on decide on what you want to dig deeper on and not just try to tackle everything at the same time, because I think then you're running into the issue that you don't really build one specific one out deep.
