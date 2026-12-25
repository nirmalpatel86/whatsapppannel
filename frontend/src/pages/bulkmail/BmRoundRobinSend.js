import ComposeMail from './ComposeMail';

const BmRoundRobinSend = () => (
  <ComposeMail mode="roundrobin" title="Round Robin" subtitle="Rotate sends across a sender group's SMTP servers" />
);

export default BmRoundRobinSend;
