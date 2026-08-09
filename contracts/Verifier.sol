// SPDX-License-Identifier: GPL-3.0
/*
    Copyright 2021 0KIMS association.

    This file is generated with [snarkJS](https://github.com/iden3/snarkjs).

    snarkJS is a free software: you can redistribute it and/or modify it
    under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    snarkJS is distributed in the hope that it will be useful, but WITHOUT
    ANY WARRANTY; without even the implied warranty of MERCHANTABILITY
    or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public
    License for more details.

    You should have received a copy of the GNU General Public License
    along with snarkJS. If not, see <https://www.gnu.org/licenses/>.
*/

pragma solidity >=0.7.0 <0.9.0;

contract Groth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 6613878492187479051836654784722745368344154632015419711826802168091617010432;
    uint256 constant alphay  = 19868875760978382366778639944126467239219062684743461112619965264517860392219;
    uint256 constant betax1  = 3071451039308194877892353590722274144282505933965170106311363602206311285244;
    uint256 constant betax2  = 3815325302125430043207011176509383806555612277842624321600377224047285705445;
    uint256 constant betay1  = 17785188758896732197675164049604745351643691232329546681467738861712103438664;
    uint256 constant betay2  = 8386547787178126058790088555766576526599269308939926243756298667994711184363;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 19018409148322902948271455188575698512749371571412118138867512497742886868064;
    uint256 constant deltax2 = 9017954557107855928692222526032708688565572574330293635364766374597458208866;
    uint256 constant deltay1 = 9702605016372542603341856231526504597823952078515602687683999400375073823081;
    uint256 constant deltay2 = 14388347090103322536724761635477199272259138612642506245688017019415699226181;

    
    uint256 constant IC0x = 19197773594462102450711323106383121523008194148616603849086027675535570076640;
    uint256 constant IC0y = 3939268542072693417272163547995520425386534497457087060989852448427684217352;
    
    uint256 constant IC1x = 20713493124791843405617316158674261790450387679648893285332120867268803137399;
    uint256 constant IC1y = 11742038531855741807866007445063600182046804562206389872941746863725249732637;
    
    uint256 constant IC2x = 18704051585934892817906712742274150749562872871361165401643663749856155127627;
    uint256 constant IC2y = 6943689650438599904090513427662714826602834264805518621771115060616443833278;
    
    uint256 constant IC3x = 8473769117522233610180063935318290671051154215991954352972203644685271107184;
    uint256 constant IC3y = 7611640555597256265841222498647784102597514286162835262963833748497904338110;
    
    uint256 constant IC4x = 16812192722534105085541590659691785061534445275033556105135958019923433957604;
    uint256 constant IC4y = 8579923279983216415104901233831458670131493531293297263107196446083576627050;
    
    uint256 constant IC5x = 10318676664745817427124319264093233109462979759037598392927697938644066035836;
    uint256 constant IC5y = 11005218730455786233347000816226337145145509902413068504857954318958556288627;
    
    uint256 constant IC6x = 9490266173186138402587070352665167350473398765686163221881140201285314562298;
    uint256 constant IC6y = 11434358431615655381640552998587540087403033889362613166347617600209358803073;
    
    uint256 constant IC7x = 13534294389070863589084914198478057586172017270031791467806418907247340848651;
    uint256 constant IC7y = 8540860025478801199892485334088088240647317490457886504275512195384209880643;
    
    uint256 constant IC8x = 10366838722461825282437712885707671650830995345760540289466692294658611236482;
    uint256 constant IC8y = 10283992276398648658797051759726992673531844222359189503040492376201569388206;
    
    uint256 constant IC9x = 18206562490907037574021404597567989259758841239918844281936134249678358600053;
    uint256 constant IC9y = 18632602264022546978544598324720020007379678444861968881984769248332660300203;
    
    uint256 constant IC10x = 12572656926836059566728424233090595073703417645959085696607549391413352460692;
    uint256 constant IC10y = 8756748898558106578560924953758001144177276961012618610010000802012407106570;
    
    uint256 constant IC11x = 2946132465639870511987189580672148582293137478001800969412235360390658659960;
    uint256 constant IC11y = 4387993139830080550193020802264864614610507645465403819872361123171284934248;
    
    uint256 constant IC12x = 3489362017698086240430386768904663849858366819721477464942425191482522909314;
    uint256 constant IC12y = 2126788308401346843242688722127642798139184128417388990851078963461354362120;
    
    uint256 constant IC13x = 3768395272520423701536131967282376447168477259635323060845998799841560442530;
    uint256 constant IC13y = 7505384137259380479614887896511277201806043156475562068729246642558729180957;
    
    uint256 constant IC14x = 4023384254455395702806994570949153391380264739067530831794812379470918033028;
    uint256 constant IC14y = 7220333698105674322134770878120181686921671811419843595496650518549005112912;
    
    uint256 constant IC15x = 20157523922360691685448733203276416055835925946905424698142492894514927151484;
    uint256 constant IC15y = 16969516497934272623151900446301949769194731954744215001619103694335665558929;
    
    uint256 constant IC16x = 17323527967710616129960922449743647974636500169427626684555152338993476491777;
    uint256 constant IC16y = 14347120250881659734723725167769338100172495185183444783610757515658778429453;
    
    uint256 constant IC17x = 15438356447556622269973581589360115040938330661350428876835651740591482067941;
    uint256 constant IC17y = 10432019743395357740838718567270808085167182436637869476453696206277009320214;
    
    uint256 constant IC18x = 9825797705589667811274890077153174333969023870414408514957413146886573370508;
    uint256 constant IC18y = 16298979974888099411172452149174795968160959406408497886976651445321422152589;
    
    uint256 constant IC19x = 11442338763939155568981253395143728091439142176238665596974357382210333607085;
    uint256 constant IC19y = 8107319209337183175138944541271125916755161446218725393235061009052227467283;
    
    uint256 constant IC20x = 16846720593427476341484821430815171824947842643001795313174884957698493295105;
    uint256 constant IC20y = 20351514550068652038489639033169209716307483154869863758091510568752097658371;
    
    uint256 constant IC21x = 20752749168627879963931979532390415866693751352402014370767415918721276844428;
    uint256 constant IC21y = 3078303003311117568688303717967467311843275116553806312727689448711497801521;
    
    uint256 constant IC22x = 10952241377872219220904985949696515545617238278256164707559134259870423338995;
    uint256 constant IC22y = 3155906307298086900401757477292744561962209461838619137866071497966446915770;
    
    uint256 constant IC23x = 19152943653741806637594089550446944290618933879256196050011690901504858808876;
    uint256 constant IC23y = 12063198399988927400588038466671683952441564261385897051603849577031915173750;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[23] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                
                g1_mulAccC(_pVk, IC21x, IC21y, calldataload(add(pubSignals, 640)))
                
                g1_mulAccC(_pVk, IC22x, IC22y, calldataload(add(pubSignals, 672)))
                
                g1_mulAccC(_pVk, IC23x, IC23y, calldataload(add(pubSignals, 704)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            
            checkField(calldataload(add(_pubSignals, 640)))
            
            checkField(calldataload(add(_pubSignals, 672)))
            
            checkField(calldataload(add(_pubSignals, 704)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }
